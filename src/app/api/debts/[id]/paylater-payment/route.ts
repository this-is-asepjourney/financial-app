import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import {
    advanceDueDateByOneMonth,
    getOrCreateCategory,
    syncBudgetSpentForExpense,
} from '@/lib/wallet-sync'

type PayLaterMode = 'installment' | 'minimum' | 'partial' | 'full' | 'convert_installment'

const MODE_LABELS: Record<PayLaterMode, string> = {
    installment: 'Bayar Tagihan Bulan Ini',
    minimum: 'Bayar Minimum',
    partial: 'Bayar Fleksibel / Sebagian',
    full: 'Percepatan Pelunasan Penuh',
    convert_installment: 'Konversi Tenor Cicilan',
}

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }
        const userId = session.user.id
        const { id } = await params

        const body = await request.json()
        const mode: PayLaterMode = body.mode
        if (!mode || !(mode in MODE_LABELS)) {
            return NextResponse.json({ error: 'Metode pembayaran PayLater tidak valid' }, { status: 400 })
        }

        const debt = await prisma.debt.findUnique({ where: { id } })
        if (!debt || debt.userId !== userId) {
            return NextResponse.json({ error: 'Tagihan PayLater tidak ditemukan' }, { status: 404 })
        }
        if (debt.remainingAmount <= 0) {
            return NextResponse.json({ error: 'Tagihan PayLater ini sudah lunas' }, { status: 400 })
        }

        // Mode 5: Convert remaining balance into a new installment tenor (no wallet debit)
        if (mode === 'convert_installment') {
            const newTenorMonths = parseInt(String(body.newTenorMonths || 3), 10)
            const monthlyInterestRate = Math.max(0, Number(body.monthlyInterestRate || 0))
            const conversionFee = Math.max(0, Number(body.conversionFee || 0))

            if (!newTenorMonths || newTenorMonths < 2 || newTenorMonths > 36) {
                return NextResponse.json(
                    { error: 'Tenor konversi cicilan harus antara 2 hingga 36 bulan' },
                    { status: 400 }
                )
            }

            const totalInterest = debt.remainingAmount * (monthlyInterestRate / 100) * newTenorMonths
            const newRemaining = Math.round(debt.remainingAmount + totalInterest + conversionFee)
            const newMonthly = Math.ceil(newRemaining / newTenorMonths)
            const nextDue = advanceDueDateByOneMonth(debt.dueDate, debt.billingDay)

            const updatedDebt = await prisma.$transaction(async (tx) => {
                const updated = await tx.debt.update({
                    where: { id },
                    data: {
                        paymentScheme: 'cicilan',
                        tenorMonths: newTenorMonths,
                        paidInstallments: 0,
                        remainingAmount: newRemaining,
                        monthlyPayment: newMonthly,
                        interestRate: monthlyInterestRate,
                        adminFee: (debt.adminFee || 0) + conversionFee,
                        dueDate: nextDue,
                    },
                })

                await tx.notification.create({
                    data: {
                        userId,
                        title: 'Konversi Cicilan PayLater Berhasil',
                        message: `${debt.name} (${debt.provider || 'PayLater'}) diubah menjadi cicilan ${newTenorMonths}x Rp${newMonthly.toLocaleString('id-ID')}/bln.`,
                        type: 'info',
                    },
                })

                return updated
            })

            return NextResponse.json({
                success: true,
                mode,
                debt: updatedDebt,
            })
        }

        // Modes 1-4: Wallet payment modes
        const walletId = body.walletId as string | undefined
        if (!walletId) {
            return NextResponse.json({ error: 'Pilih dompet sumber dana pembayaran' }, { status: 400 })
        }

        const wallet = await prisma.wallet.findUnique({ where: { id: walletId } })
        if (!wallet || wallet.userId !== userId) {
            return NextResponse.json({ error: 'Dompet tidak ditemukan' }, { status: 404 })
        }

        const feeAmount = Math.max(0, Number(body.feeAmount || 0))
        const earlyPayoffDiscount = Math.max(0, Number(body.earlyPayoffDiscount || 0))
        let principalReduction = 0
        let totalDebit = 0

        if (mode === 'installment') {
            const rawAmt = body.amount !== undefined ? Number(body.amount) : Math.min(debt.monthlyPayment, debt.remainingAmount)
            principalReduction = Math.min(debt.remainingAmount, Math.max(0, rawAmt))
            totalDebit = principalReduction + feeAmount
        } else if (mode === 'minimum') {
            const pct = debt.minPaymentPercent || 10
            const minRequired = Math.min(
                debt.remainingAmount,
                Math.max(50000, Math.ceil(debt.remainingAmount * (pct / 100)))
            )
            const requested = body.amount !== undefined ? Number(body.amount) : minRequired
            if (requested < minRequired && debt.remainingAmount > minRequired) {
                return NextResponse.json(
                    { error: `Nominal bayar minimum adalah Rp${minRequired.toLocaleString('id-ID')}` },
                    { status: 400 }
                )
            }
            principalReduction = Math.min(debt.remainingAmount, Math.max(0, requested))
            totalDebit = principalReduction + feeAmount
        } else if (mode === 'partial') {
            const requested = Number(body.amount || 0)
            if (requested <= 0) {
                return NextResponse.json({ error: 'Nominal pembayaran harus lebih dari 0' }, { status: 400 })
            }
            if (requested > debt.remainingAmount) {
                return NextResponse.json(
                    { error: 'Nominal pokok melebihi sisa tagihan PayLater' },
                    { status: 400 }
                )
            }
            principalReduction = requested
            totalDebit = principalReduction + feeAmount
        } else if (mode === 'full') {
            principalReduction = debt.remainingAmount
            totalDebit = Math.max(0, debt.remainingAmount - earlyPayoffDiscount) + feeAmount
        }

        if (principalReduction <= 0 || totalDebit <= 0) {
            return NextResponse.json({ error: 'Nominal pembayaran tidak valid' }, { status: 400 })
        }

        if (wallet.balance < totalDebit) {
            return NextResponse.json(
                { error: `Saldo dompet ${wallet.name} tidak mencukupi (butuh Rp${totalDebit.toLocaleString('id-ID')})` },
                { status: 400 }
            )
        }

        const newRemaining = Math.max(0, debt.remainingAmount - principalReduction)
        const shouldIncrementInstallment =
            mode === 'installment' ||
            (mode === 'partial' && principalReduction >= debt.monthlyPayment)
        const newPaidInstallments =
            mode === 'full' || newRemaining === 0
                ? debt.tenorMonths ?? debt.paidInstallments + 1
                : shouldIncrementInstallment
                    ? debt.paidInstallments + 1
                    : debt.paidInstallments

        const shouldAdvanceDueDate =
            newRemaining > 0 &&
            (mode === 'installment' ||
                mode === 'minimum' ||
                (mode === 'partial' && principalReduction >= debt.monthlyPayment))

        const nextDueDate = shouldAdvanceDueDate
            ? advanceDueDateByOneMonth(debt.dueDate, debt.billingDay)
            : debt.dueDate

        const now = new Date()
        const providerLabel = debt.provider || 'PayLater'
        const description = `Bayar PayLater (${providerLabel}): ${debt.name} [${MODE_LABELS[mode]}]`

        const result = await prisma.$transaction(async (tx) => {
            const updatedDebt = await tx.debt.update({
                where: { id },
                data: {
                    remainingAmount: newRemaining,
                    paidInstallments: newPaidInstallments,
                    dueDate: nextDueDate,
                },
            })

            const categoryId = await getOrCreateCategory(tx, userId, {
                name: 'Tagihan & Pembayaran',
                type: 'expense',
                color: '#F43F5E',
                isDebtPayment: true,
            })

            const updatedWallet = await tx.wallet.update({
                where: { id: walletId },
                data: { balance: { decrement: totalDebit } },
            })

            const transaction = await tx.transaction.create({
                data: {
                    userId,
                    walletId,
                    categoryId,
                    amount: totalDebit,
                    type: 'expense',
                    description,
                    date: now,
                },
            })

            await syncBudgetSpentForExpense(tx, userId, categoryId, totalDebit, now)

            await tx.notification.create({
                data: {
                    userId,
                    title: newRemaining === 0 ? 'Tagihan PayLater Lunas!' : 'Pembayaran PayLater Tercatat',
                    message:
                        newRemaining === 0
                            ? `${debt.name} (${providerLabel}) telah lunas sebesar Rp${totalDebit.toLocaleString('id-ID')} dari ${wallet.name}.`
                            : `Pembayaran Rp${totalDebit.toLocaleString('id-ID')} untuk ${debt.name} (${providerLabel}) berhasil. Sisa: Rp${newRemaining.toLocaleString('id-ID')}.`,
                    type: 'success',
                },
            })

            return { updatedDebt, updatedWallet, transaction }
        })

        return NextResponse.json({
            success: true,
            mode,
            totalDebit,
            principalReduction,
            debt: result.updatedDebt,
            newWalletBalance: result.updatedWallet.balance,
            transaction: result.transaction,
        })
    } catch (error) {
        console.error('Error processing PayLater payment:', error)
        return NextResponse.json(
            { error: 'Gagal memproses pembayaran PayLater' },
            { status: 500 }
        )
    }
}
