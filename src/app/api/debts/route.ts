import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getOrCreateCategory, getNextMonthlyDueDate } from '@/lib/wallet-sync'

export async function GET() {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const userId = session.user.id

        const debts = await prisma.debt.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
        })

        const regularDebts = debts.filter((d) => d.debtType === 'debt' && d.type !== 'paylater')
        const paylaterDebts = debts.filter((d) => d.debtType === 'debt' && d.type === 'paylater')
        const allDebtsOnly = debts.filter((d) => d.debtType === 'debt')
        const receivablesOnly = debts.filter((d) => d.debtType === 'receivable')

        const summary = {
            totalRemainingAmount: regularDebts.reduce((s, d) => s + d.remainingAmount, 0),
            totalMonthlyPayment: regularDebts
                .filter((d) => d.remainingAmount > 0)
                .reduce((s, d) => s + Math.min(d.monthlyPayment, d.remainingAmount), 0),
            totalOriginalAmount: regularDebts.reduce((s, d) => s + d.totalAmount, 0),
            count: regularDebts.length,
        }

        const activePaylater = paylaterDebts.filter((d) => d.remainingAmount > 0)
        // Group creditLimit by provider (avoid counting same provider's limit multiple times if repeated)
        const limitByProvider = new Map<string, number>()
        for (const p of paylaterDebts) {
            if (p.creditLimit && p.creditLimit > 0) {
                const key = (p.provider || p.name).toLowerCase()
                limitByProvider.set(key, Math.max(limitByProvider.get(key) || 0, p.creditLimit))
            }
        }
        const totalCreditLimit = Array.from(limitByProvider.values()).reduce((s, v) => s + v, 0)
        const paylaterRemaining = paylaterDebts.reduce((s, d) => s + d.remainingAmount, 0)

        const paylaterSummary = {
            totalRemainingAmount: paylaterRemaining,
            totalMonthlyPayment: activePaylater.reduce(
                (s, d) => s + Math.min(d.monthlyPayment, d.remainingAmount),
                0
            ),
            totalOriginalAmount: paylaterDebts.reduce((s, d) => s + d.totalAmount, 0),
            totalCreditLimit,
            utilizationPct: totalCreditLimit > 0 ? Math.min(100, (paylaterRemaining / totalCreditLimit) * 100) : 0,
            count: paylaterDebts.length,
            activeCount: activePaylater.length,
        }

        const allDebtSummary = {
            totalRemainingAmount: allDebtsOnly.reduce((s, d) => s + d.remainingAmount, 0),
            totalMonthlyPayment: allDebtsOnly
                .filter((d) => d.remainingAmount > 0)
                .reduce((s, d) => s + Math.min(d.monthlyPayment, d.remainingAmount), 0),
            totalOriginalAmount: allDebtsOnly.reduce((s, d) => s + d.totalAmount, 0),
            count: allDebtsOnly.length,
        }

        const receivableSummary = {
            totalRemainingAmount: receivablesOnly.reduce((s, d) => s + d.remainingAmount, 0),
            totalMonthlyPayment: receivablesOnly.reduce((s, d) => s + d.monthlyPayment, 0),
            totalOriginalAmount: receivablesOnly.reduce((s, d) => s + d.totalAmount, 0),
            count: receivablesOnly.length,
        }

        return NextResponse.json({
            debts,
            summary,
            paylaterSummary,
            allDebtSummary,
            receivableSummary,
        })
    } catch (error) {
        console.error('Error fetching debts:', error)
        return NextResponse.json({ error: 'Gagal mengambil data utang' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const userId = session.user.id

        const body = await request.json()
        const {
            name,
            type,
            debtType,
            totalAmount,
            remainingAmount,
            monthlyPayment,
            interestRate,
            dueDate,
            walletId,
            provider,
            creditLimit,
            paymentScheme,
            tenorMonths,
            paidInstallments,
            adminFee,
            billingDay,
            lateFeeRate,
            minPaymentPercent,
        } = body

        if (!name || !type || totalAmount === undefined || remainingAmount === undefined || monthlyPayment === undefined) {
            return NextResponse.json(
                { error: 'Nama, tipe, jumlah total, sisa utang, dan cicilan bulanan harus diisi' },
                { status: 400 }
            )
        }

        const parsedTotal = parseFloat(totalAmount)
        const parsedRemaining = parseFloat(remainingAmount)
        const parsedMonthly = parseFloat(monthlyPayment)
        const isPayLater = type === 'paylater'
        const actualDebtType = isPayLater ? 'debt' : (debtType || 'debt')

        const parsedBillingDay = billingDay ? parseInt(billingDay.toString(), 10) : null
        const resolvedDueDate = dueDate
            ? new Date(dueDate)
            : isPayLater && parsedBillingDay
                ? getNextMonthlyDueDate(parsedBillingDay)
                : null

        const debtPayload = {
            userId,
            name,
            type,
            debtType: actualDebtType,
            totalAmount: parsedTotal,
            remainingAmount: parsedRemaining,
            monthlyPayment: parsedMonthly,
            interestRate: interestRate ? parseFloat(interestRate) : null,
            dueDate: resolvedDueDate,
            provider: provider || null,
            creditLimit: creditLimit ? parseFloat(creditLimit) : null,
            paymentScheme: paymentScheme || (isPayLater ? 'cicilan' : null),
            tenorMonths: tenorMonths ? parseInt(tenorMonths.toString(), 10) : null,
            paidInstallments: paidInstallments ? parseInt(paidInstallments.toString(), 10) : 0,
            adminFee: adminFee ? parseFloat(adminFee) : null,
            billingDay: parsedBillingDay,
            lateFeeRate: lateFeeRate ? parseFloat(lateFeeRate) : null,
            minPaymentPercent: minPaymentPercent ? parseFloat(minPaymentPercent) : null,
        }

        let debt

        if (walletId) {
            const wallet = await prisma.wallet.findUnique({ where: { id: walletId } })
            if (!wallet || wallet.userId !== userId) {
                return NextResponse.json({ error: 'Dompet tidak ditemukan' }, { status: 404 })
            }
            if (actualDebtType === 'receivable' && wallet.balance < parsedTotal) {
                return NextResponse.json({ error: 'Saldo dompet tidak mencukupi untuk memberikan pinjaman' }, { status: 400 })
            }

            debt = await prisma.$transaction(async (tx) => {
                const newDebt = await tx.debt.create({ data: debtPayload })

                const txType = actualDebtType === 'receivable' ? 'expense' : 'income'
                const categoryId = await getOrCreateCategory(tx, userId, {
                    name: txType === 'income' ? 'Pemasukan Piutang/Utang' : 'Tagihan & Pembayaran',
                    type: txType,
                    color: txType === 'income' ? '#10B981' : '#F43F5E',
                    isDebtPayment: txType === 'expense',
                })

                await tx.transaction.create({
                    data: {
                        userId,
                        amount: parsedTotal,
                        type: txType,
                        categoryId,
                        walletId,
                        description: `${actualDebtType === 'receivable' ? 'Piutang' : isPayLater ? 'Pencairan PayLater' : 'Utang'}: ${name}`,
                        date: new Date(),
                    },
                })

                await tx.wallet.update({
                    where: { id: walletId },
                    data: {
                        balance: actualDebtType === 'receivable'
                            ? { decrement: parsedTotal }
                            : { increment: parsedTotal },
                    },
                })

                return newDebt
            })
        } else {
            debt = await prisma.debt.create({ data: debtPayload })
        }

        return NextResponse.json({ debt }, { status: 201 })
    } catch (error) {
        console.error('Error creating debt:', error)
        return NextResponse.json({ error: 'Gagal menambahkan utang' }, { status: 500 })
    }
}
