import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getNextMonthlyDueDate } from '@/lib/wallet-sync'

export async function PUT(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const userId = session.user.id

        const { id } = await params
        const existing = await prisma.debt.findUnique({ where: { id } })
        if (!existing || existing.userId !== userId) {
            return NextResponse.json({ error: 'Data utang/piutang tidak ditemukan' }, { status: 404 })
        }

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

        const parsedBillingDay = billingDay ? parseInt(billingDay.toString(), 10) : null
        const resolvedDueDate = dueDate
            ? new Date(dueDate)
            : type === 'paylater' && parsedBillingDay
                ? getNextMonthlyDueDate(parsedBillingDay)
                : null

        const debt = await prisma.debt.update({
            where: { id },
            data: {
                name,
                type,
                ...(debtType ? { debtType: type === 'paylater' ? 'debt' : debtType } : {}),
                totalAmount: parseFloat(totalAmount),
                remainingAmount: parseFloat(remainingAmount),
                monthlyPayment: parseFloat(monthlyPayment),
                interestRate: interestRate ? parseFloat(interestRate) : null,
                dueDate: resolvedDueDate,
                ...(provider !== undefined ? { provider: provider || null } : {}),
                ...(creditLimit !== undefined ? { creditLimit: creditLimit ? parseFloat(creditLimit) : null } : {}),
                ...(paymentScheme !== undefined ? { paymentScheme: paymentScheme || null } : {}),
                ...(tenorMonths !== undefined ? { tenorMonths: tenorMonths ? parseInt(tenorMonths.toString(), 10) : null } : {}),
                ...(paidInstallments !== undefined ? { paidInstallments: parseInt(paidInstallments.toString(), 10) || 0 } : {}),
                ...(adminFee !== undefined ? { adminFee: adminFee ? parseFloat(adminFee) : null } : {}),
                ...(billingDay !== undefined ? { billingDay: parsedBillingDay } : {}),
                ...(lateFeeRate !== undefined ? { lateFeeRate: lateFeeRate ? parseFloat(lateFeeRate) : null } : {}),
                ...(minPaymentPercent !== undefined ? { minPaymentPercent: minPaymentPercent ? parseFloat(minPaymentPercent) : null } : {}),
            },
        })

        return NextResponse.json({ debt })
    } catch (error) {
        console.error('Error updating debt:', error)
        return NextResponse.json({ error: 'Gagal mengupdate utang' }, { status: 500 })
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
        const existing = await prisma.debt.findUnique({ where: { id } })
        if (!existing || existing.userId !== userId) {
            return NextResponse.json({ error: 'Data utang/piutang tidak ditemukan' }, { status: 404 })
        }

        await prisma.debt.delete({ where: { id } })

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Error deleting debt:', error)
        return NextResponse.json({ error: 'Gagal menghapus utang' }, { status: 500 })
    }
}
