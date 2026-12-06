import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { walletSchema, walletSalarySchema } from '@/lib/validation'
import { getMonthKey } from '@/lib/salary-service'

export async function PUT(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const userId = session.user.id

        const { id } = await params
        const currentWallet = await prisma.wallet.findUnique({ where: { id } })
        if (!currentWallet || currentWallet.userId !== userId) {
            return NextResponse.json({ error: 'Dompet tidak ditemukan' }, { status: 404 })
        }

        const body = await request.json()

        // Allow partial updates for balance only, or full update for editing wallet
        if (body.balance !== undefined && !body.name) {
            const wallet = await prisma.wallet.update({
                where: { id },
                data: { balance: body.balance }
            })

            if (currentWallet.balance !== body.balance) {
                const diff = body.balance - currentWallet.balance
                await prisma.transaction.create({
                    data: {
                        userId,
                        amount: Math.abs(diff),
                        type: diff > 0 ? 'income' : 'expense',
                        description: 'Penyesuaian Saldo',
                        date: new Date(),
                        walletId: id,
                    }
                })
            }

            return NextResponse.json({ wallet })
        }

        const validation = walletSchema.safeParse(body)
        if (!validation.success) {
            return NextResponse.json(
                { error: 'Validasi gagal', details: validation.error.issues },
                { status: 400 }
            )
        }

        const {
            name,
            type,
            balance,
            purpose,
            salaryEnabled,
            salaryAmount,
            salaryDay,
            salaryAutoCredit,
            salaryDescription,
            markCurrentMonthCredited,
        } = validation.data

        if (salaryEnabled && (!salaryAmount || salaryAmount <= 0 || !salaryDay || salaryDay < 1 || salaryDay > 31)) {
            return NextResponse.json(
                { error: 'Nominal gaji (> 0) dan tanggal gajian (1-31) wajib diisi saat pemasukan gajian aktif' },
                { status: 400 }
            )
        }

        const nextLastCreditedMonth =
            salaryEnabled && markCurrentMonthCredited === true
                ? getMonthKey(new Date())
                : currentWallet.lastSalaryCreditedMonth

        const wallet = await prisma.wallet.update({
            where: { id },
            data: {
                name,
                type,
                balance: balance !== undefined ? balance : currentWallet.balance,
                purpose: purpose || 'operasional',
                salaryEnabled: Boolean(salaryEnabled),
                salaryAmount: salaryEnabled ? salaryAmount ?? null : null,
                salaryDay: salaryEnabled ? salaryDay ?? null : null,
                salaryAutoCredit: salaryAutoCredit ?? true,
                salaryDescription: salaryEnabled ? (salaryDescription?.trim() || null) : null,
                lastSalaryCreditedMonth: nextLastCreditedMonth,
            },
        })

        if (balance !== undefined && currentWallet.balance !== balance) {
            const diff = balance - currentWallet.balance
            await prisma.transaction.create({
                data: {
                    userId,
                    amount: Math.abs(diff),
                    type: diff > 0 ? 'income' : 'expense',
                    description: 'Penyesuaian Saldo',
                    date: new Date(),
                    walletId: id,
                }
            })
        }

        return NextResponse.json({ wallet })
    } catch (error) {
        console.error('Error updating wallet:', error)
        return NextResponse.json(
            { error: 'Gagal mengupdate dompet' },
            { status: 500 }
        )
    }
}

export async function PATCH(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const userId = session.user.id

        const { id } = await params
        const currentWallet = await prisma.wallet.findUnique({ where: { id } })
        if (!currentWallet || currentWallet.userId !== userId) {
            return NextResponse.json({ error: 'Dompet tidak ditemukan' }, { status: 404 })
        }

        const body = await request.json()
        const validation = walletSalarySchema.safeParse(body)
        if (!validation.success) {
            return NextResponse.json(
                { error: validation.error.issues[0]?.message || 'Validasi gagal', details: validation.error.issues },
                { status: 400 }
            )
        }

        const {
            salaryEnabled,
            salaryAmount,
            salaryDay,
            salaryAutoCredit,
            salaryDescription,
            markCurrentMonthCredited,
        } = validation.data

        const nextLastCreditedMonth =
            salaryEnabled && markCurrentMonthCredited === true
                ? getMonthKey(new Date())
                : currentWallet.lastSalaryCreditedMonth

        const wallet = await prisma.wallet.update({
            where: { id },
            data: {
                salaryEnabled,
                salaryAmount: salaryEnabled ? salaryAmount ?? null : null,
                salaryDay: salaryEnabled ? salaryDay ?? null : null,
                salaryAutoCredit: salaryAutoCredit ?? true,
                salaryDescription: salaryEnabled ? (salaryDescription?.trim() || null) : null,
                lastSalaryCreditedMonth: nextLastCreditedMonth,
            },
        })

        return NextResponse.json({ wallet })
    } catch (error) {
        console.error('Error updating wallet salary config:', error)
        return NextResponse.json(
            { error: 'Gagal menyimpan pengaturan gajian dompet' },
            { status: 500 }
        )
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const userId = session.user.id

        const { id } = await params
        const currentWallet = await prisma.wallet.findUnique({ where: { id } })
        if (!currentWallet || currentWallet.userId !== userId) {
            return NextResponse.json({ error: 'Dompet tidak ditemukan' }, { status: 404 })
        }

        await prisma.wallet.delete({
            where: { id },
        })
        return NextResponse.json({ success: true })
    } catch (err) {
        console.error('Error deleting wallet:', err)
        return NextResponse.json(
            { error: 'Gagal menghapus dompet' },
            { status: 500 }
        )
    }
}
