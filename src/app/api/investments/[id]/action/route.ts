import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getOrCreateCategory } from '@/lib/wallet-sync'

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
        const { action, amount, walletId, notes } = body

        if (action !== 'topup' && action !== 'liquidate') {
            return NextResponse.json({ error: 'Aksi tidak valid' }, { status: 400 })
        }

        const parsedAmount = Number(amount)
        if (!parsedAmount || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
            return NextResponse.json({ error: 'Nominal harus lebih dari 0' }, { status: 400 })
        }

        if (!walletId) {
            return NextResponse.json({ error: 'Dompet harus dipilih' }, { status: 400 })
        }

        const [investment, wallet] = await Promise.all([
            prisma.investment.findUnique({ where: { id } }),
            prisma.wallet.findUnique({ where: { id: walletId } }),
        ])

        if (!investment || investment.userId !== userId) {
            return NextResponse.json({ error: 'Investasi tidak ditemukan' }, { status: 404 })
        }
        if (!wallet || wallet.userId !== userId) {
            return NextResponse.json({ error: 'Dompet tidak ditemukan' }, { status: 404 })
        }

        const currentVal = investment.currentValue ?? investment.amount

        if (action === 'topup') {
            if (wallet.balance < parsedAmount) {
                return NextResponse.json({ error: 'Saldo dompet tidak mencukupi' }, { status: 400 })
            }

            const updated = await prisma.$transaction(async (tx) => {
                const inv = await tx.investment.update({
                    where: { id },
                    data: {
                        amount: { increment: parsedAmount },
                        currentValue: currentVal + parsedAmount,
                    },
                })

                const categoryId = await getOrCreateCategory(tx, userId, {
                    name: 'Investasi',
                    type: 'expense',
                    color: '#14B8A6',
                    icon: 'trending-up',
                })

                await tx.wallet.update({
                    where: { id: walletId },
                    data: { balance: { decrement: parsedAmount } },
                })

                await tx.transaction.create({
                    data: {
                        userId,
                        amount: parsedAmount,
                        type: 'expense',
                        categoryId,
                        walletId,
                        description: notes?.trim()
                            ? `Top-Up Investasi (${investment.name}): ${notes.trim()}`
                            : `Top-Up Investasi: ${investment.name}`,
                        date: new Date(),
                    },
                })

                return inv
            })

            return NextResponse.json({ success: true, investment: updated })
        }

        // action === 'liquidate'
        if (parsedAmount > currentVal) {
            return NextResponse.json(
                { error: 'Nominal pencairan melebihi nilai investasi saat ini' },
                { status: 400 }
            )
        }

        const remainingVal = Math.max(0, currentVal - parsedAmount)
        const ratioRemaining = currentVal > 0 ? remainingVal / currentVal : 0
        const newCostBasis = Math.round(investment.amount * ratioRemaining)
        const fullyLiquidated = remainingVal <= 0

        await prisma.$transaction(async (tx) => {
            if (fullyLiquidated) {
                await tx.investment.delete({ where: { id } })
            } else {
                await tx.investment.update({
                    where: { id },
                    data: {
                        amount: newCostBasis,
                        currentValue: remainingVal,
                    },
                })
            }

            const categoryId = await getOrCreateCategory(tx, userId, {
                name: 'Hasil Investasi',
                type: 'income',
                color: '#10B981',
                icon: 'trending-up',
            })

            await tx.wallet.update({
                where: { id: walletId },
                data: { balance: { increment: parsedAmount } },
            })

            await tx.transaction.create({
                data: {
                    userId,
                    amount: parsedAmount,
                    type: 'income',
                    categoryId,
                    walletId,
                    description: notes?.trim()
                        ? `Pencairan Investasi (${investment.name}): ${notes.trim()}`
                        : `Pencairan Investasi: ${investment.name}`,
                    date: new Date(),
                },
            })
        })

        return NextResponse.json({
            success: true,
            fullyLiquidated,
            remainingValue: remainingVal,
        })
    } catch (error) {
        console.error('Error processing investment action:', error)
        return NextResponse.json(
            { error: 'Gagal memproses aksi investasi' },
            { status: 500 }
        )
    }
}
