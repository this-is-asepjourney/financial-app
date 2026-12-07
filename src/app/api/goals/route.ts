import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { goalSchema } from '@/lib/validation'
import { getOrCreateCategory } from '@/lib/wallet-sync'

export async function GET(request: Request) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const userId = session.user.id

        const { searchParams } = new URL(request.url)
        const status = searchParams.get('status')
        const where: { userId: string; status?: string } = { userId }
        if (status && status !== 'all') where.status = status

        const goals = await prisma.financialGoal.findMany({
            where,
            orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
        })

        return NextResponse.json({ goals })
    } catch (error) {
        console.error('Error fetching goals:', error)
        return NextResponse.json(
            { error: 'Gagal mengambil goals' },
            { status: 500 }
        )
    }
}

export async function POST(request: Request) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const userId = session.user.id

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
        const initialAmount = currentAmount || 0

        if (walletId && initialAmount > 0) {
            const wallet = await prisma.wallet.findUnique({ where: { id: walletId } })
            if (!wallet || wallet.userId !== userId) {
                return NextResponse.json({ error: 'Dompet tidak ditemukan' }, { status: 404 })
            }
            if (wallet.balance < initialAmount) {
                return NextResponse.json({ error: 'Saldo dompet tidak mencukupi untuk setoran awal' }, { status: 400 })
            }

            const goal = await prisma.$transaction(async (tx) => {
                const created = await tx.financialGoal.create({
                    data: {
                        userId,
                        name,
                        targetAmount,
                        currentAmount: initialAmount,
                        deadline: deadline ? new Date(deadline) : null,
                        priority,
                        status: initialAmount >= targetAmount ? 'completed' : 'active',
                    },
                })

                const categoryId = await getOrCreateCategory(tx, userId, {
                    name: 'Tabungan & Goals',
                    type: 'expense',
                    color: '#6366F1',
                    icon: 'target',
                })

                await tx.wallet.update({
                    where: { id: walletId },
                    data: { balance: { decrement: initialAmount } },
                })

                await tx.transaction.create({
                    data: {
                        userId,
                        amount: initialAmount,
                        type: 'expense',
                        categoryId,
                        walletId,
                        description: `Alokasi Awal Goal: ${name}`,
                        date: new Date(),
                    },
                })

                return created
            })

            return NextResponse.json({ goal }, { status: 201 })
        }

        const goal = await prisma.financialGoal.create({
            data: {
                userId,
                name,
                targetAmount,
                currentAmount: initialAmount,
                deadline: deadline ? new Date(deadline) : null,
                priority,
                status: initialAmount >= targetAmount ? 'completed' : 'active',
            },
        })

        return NextResponse.json({ goal }, { status: 201 })
    } catch (error) {
        console.error('Error creating goal:', error)
        return NextResponse.json(
            { error: 'Gagal membuat goal' },
            { status: 500 }
        )
    }
}