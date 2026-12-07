import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getOrCreateCategory } from '@/lib/wallet-sync'

export async function GET() {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const userId = session.user.id

        const investments = await prisma.investment.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
        })

        const summary = {
            totalCurrentValue: investments.reduce((s, i) => s + (i.currentValue ?? i.amount), 0),
            totalCost: investments.reduce((s, i) => s + i.amount, 0),
            count: investments.length,
        }

        return NextResponse.json({ investments, summary })
    } catch (error) {
        console.error('Error fetching investments:', error)
        return NextResponse.json({ error: 'Gagal mengambil data investasi' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const userId = session.user.id

        const body = await request.json()
        const { name, type, amount, currentValue, returns, startDate, notes, walletId } = body

        if (!name || !type || !amount || !startDate) {
            return NextResponse.json(
                { error: 'Nama, tipe, modal awal, dan tanggal mulai harus diisi' },
                { status: 400 }
            )
        }

        const parsedAmount = parseFloat(amount)
        if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
            return NextResponse.json({ error: 'Modal awal harus lebih dari 0' }, { status: 400 })
        }

        if (walletId) {
            const wallet = await prisma.wallet.findUnique({ where: { id: walletId } })
            if (!wallet || wallet.userId !== userId) {
                return NextResponse.json({ error: 'Dompet sumber dana tidak ditemukan' }, { status: 404 })
            }
            if (wallet.balance < parsedAmount) {
                return NextResponse.json({ error: 'Saldo dompet tidak mencukupi' }, { status: 400 })
            }

            const investment = await prisma.$transaction(async (tx) => {
                const created = await tx.investment.create({
                    data: {
                        userId,
                        name,
                        type,
                        amount: parsedAmount,
                        currentValue: currentValue ? parseFloat(currentValue) : parsedAmount,
                        returns: returns ? parseFloat(returns) : null,
                        startDate: new Date(startDate),
                        notes: notes || null,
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
                        description: `Pembelian Investasi: ${name}`,
                        date: new Date(),
                    },
                })

                return created
            })

            return NextResponse.json({ investment }, { status: 201 })
        }

        const investment = await prisma.investment.create({
            data: {
                userId,
                name,
                type,
                amount: parsedAmount,
                currentValue: currentValue ? parseFloat(currentValue) : null,
                returns: returns ? parseFloat(returns) : null,
                startDate: new Date(startDate),
                notes: notes || null,
            },
        })

        return NextResponse.json({ investment }, { status: 201 })
    } catch (error) {
        console.error('Error creating investment:', error)
        return NextResponse.json({ error: 'Gagal menambahkan investasi' }, { status: 500 })
    }
}
