import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { goalSchema } from '@/lib/validation'
import { getOrCreateCategory } from '@/lib/wallet-sync'

export async function PUT(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const userId = session.user.id

        const { id } = await params
        const body = await request.json()
        const validation = goalSchema.safeParse(body)

        if (!validation.success) {
            return NextResponse.json(
                { error: 'Validasi gagal', details: validation.error.issues },
                { status: 400 }
            )
        }

        const { name, targetAmount, currentAmount, deadline, priority } = validation.data
        const walletId = typeof body.walletId === 'string' && body.walletId ? body.walletId : null
        const toWalletId = typeof body.toWalletId === 'string' && body.toWalletId ? body.toWalletId : null

        const oldGoal = await prisma.financialGoal.findUnique({
            where: { id }
        })

        if (!oldGoal || oldGoal.userId !== userId) {
            return NextResponse.json({ error: 'Goal tidak ditemukan' }, { status: 404 })
        }

        let status = body.status || 'active'
        if (currentAmount >= targetAmount && status !== 'cancelled') {
            status = 'completed'
        }

        const topUpAmount = currentAmount - oldGoal.currentAmount

        if (walletId && topUpAmount > 0) {
            const sourceWallet = await prisma.wallet.findUnique({ where: { id: walletId } })
            if (!sourceWallet || sourceWallet.userId !== userId) {
                return NextResponse.json({ error: 'Dompet sumber dana tidak ditemukan' }, { status: 404 })
            }
            if (sourceWallet.balance < topUpAmount) {
                return NextResponse.json({ error: 'Saldo dompet tidak mencukupi' }, { status: 400 })
            }

            if (toWalletId && toWalletId !== walletId) {
                const destWallet = await prisma.wallet.findUnique({ where: { id: toWalletId } })
                if (!destWallet || destWallet.userId !== userId) {
                    return NextResponse.json({ error: 'Dompet tujuan tabungan tidak ditemukan' }, { status: 404 })
                }
            }

            const goal = await prisma.$transaction(async (tx) => {
                const updated = await tx.financialGoal.update({
                    where: { id },
                    data: {
                        name,
                        targetAmount,
                        currentAmount,
                        deadline: deadline ? new Date(deadline) : null,
                        priority,
                        status,
                    },
                })

                await tx.wallet.update({
                    where: { id: walletId },
                    data: { balance: { decrement: topUpAmount } },
                })

                if (toWalletId && toWalletId !== walletId) {
                    await tx.wallet.update({
                        where: { id: toWalletId },
                        data: { balance: { increment: topUpAmount } },
                    })
                    await tx.transaction.create({
                        data: {
                            userId,
                            amount: topUpAmount,
                            type: 'transfer',
                            walletId,
                            toWalletId,
                            description: `Top-Up Goal: ${name}`,
                            date: new Date(),
                        },
                    })
                } else {
                    const categoryId = await getOrCreateCategory(tx, userId, {
                        name: 'Tabungan & Goals',
                        type: 'expense',
                        color: '#6366F1',
                        icon: 'target',
                    })
                    await tx.transaction.create({
                        data: {
                            userId,
                            amount: topUpAmount,
                            type: 'expense',
                            categoryId,
                            walletId,
                            description: `Top-Up Goal: ${name}`,
                            date: new Date(),
                        },
                    })
                }

                return updated
            })

            return NextResponse.json({ goal })
        }

        const goal = await prisma.financialGoal.update({
            where: { id },
            data: {
                name,
                targetAmount,
                currentAmount,
                deadline: deadline ? new Date(deadline) : null,
                priority,
                status,
            },
        })

        return NextResponse.json({ goal })
    } catch (error) {
        console.error('Error updating goal:', error)
        return NextResponse.json(
            { error: 'Gagal mengupdate goal' },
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
        const existing = await prisma.financialGoal.findUnique({ where: { id } })
        if (!existing || existing.userId !== userId) {
            return NextResponse.json({ error: 'Goal tidak ditemukan' }, { status: 404 })
        }

        await prisma.financialGoal.delete({
            where: { id },
        })

        return NextResponse.json({ success: true })
    } catch (err) {
        console.error('Error deleting goal:', err)
        return NextResponse.json(
            { error: 'Gagal menghapus goal' },
            { status: 500 }
        )
    }
}