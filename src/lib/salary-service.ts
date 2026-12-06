import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'

export function getMonthKey(date: Date = new Date()): string {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    return `${year}-${month}`
}

export function getClampedPaydayDate(year: number, monthIndex: number, salaryDay: number): Date {
    const lastDay = new Date(year, monthIndex + 1, 0).getDate()
    const clampedDay = Math.min(Math.max(1, salaryDay), lastDay)
    return new Date(year, monthIndex, clampedDay, 9, 0, 0, 0)
}

async function getOrCreateSalaryCategory(tx: Prisma.TransactionClient, userId: string): Promise<string> {
    const existing = await tx.category.findFirst({
        where: { userId, type: 'income', name: 'Gaji' },
        select: { id: true },
    })
    if (existing) return existing.id

    const created = await tx.category.create({
        data: {
            userId,
            name: 'Gaji',
            type: 'income',
            icon: 'zap',
            color: '#10B981',
        },
        select: { id: true },
    })
    return created.id
}

export interface CreditSalaryOptions {
    monthKey?: string
    force?: boolean
    customAmount?: number
    customDate?: Date
    customDescription?: string
}

export async function creditSalaryForWallet(
    walletId: string,
    userId: string,
    options?: CreditSalaryOptions
) {
    return prisma.$transaction(async (tx) => {
        const wallet = await tx.wallet.findUnique({
            where: { id: walletId },
        })

        if (!wallet || wallet.userId !== userId) {
            return { credited: false as const, reason: 'not_found' as const }
        }

        const amount = options?.customAmount ?? wallet.salaryAmount ?? 0
        if (!amount || amount <= 0) {
            return { credited: false as const, reason: 'invalid_amount' as const }
        }

        const now = new Date()
        const txDate = options?.customDate ? new Date(options.customDate) : now
        const monthKey = options?.monthKey || getMonthKey(txDate)

        if (!options?.force) {
            const updated = await tx.wallet.updateMany({
                where: {
                    id: walletId,
                    userId,
                    OR: [
                        { lastSalaryCreditedMonth: null },
                        { lastSalaryCreditedMonth: { not: monthKey } },
                    ],
                },
                data: {
                    lastSalaryCreditedMonth: monthKey,
                    balance: { increment: amount },
                },
            })

            if (updated.count === 0) {
                return { credited: false as const, reason: 'already_credited' as const }
            }
        } else {
            await tx.wallet.update({
                where: { id: walletId },
                data: {
                    lastSalaryCreditedMonth: monthKey,
                    balance: { increment: amount },
                },
            })
        }

        const categoryId = await getOrCreateSalaryCategory(tx, userId)
        const description =
            options?.customDescription?.trim() ||
            wallet.salaryDescription?.trim() ||
            `Gaji Bulanan - ${wallet.name}`

        const transaction = await tx.transaction.create({
            data: {
                userId,
                amount,
                type: 'income',
                categoryId,
                walletId: wallet.id,
                description,
                date: txDate,
                isRecurring: true,
                recurringType: 'monthly',
            },
            include: {
                category: {
                    select: { id: true, name: true, icon: true, color: true },
                },
                wallet: {
                    select: { id: true, name: true, type: true },
                },
            },
        })

        await tx.notification.create({
            data: {
                userId,
                title: 'Pemasukan Gajian Tercatat',
                message: `Gajian sebesar Rp${amount.toLocaleString('id-ID')} telah masuk ke dompet ${wallet.name}.`,
                type: 'success',
            },
        })

        return {
            credited: true as const,
            transaction,
            amount,
            walletId: wallet.id,
            walletName: wallet.name,
            monthKey,
        }
    })
}

export async function processDueSalariesForUser(userId: string) {
    const now = new Date()
    const currentMonthKey = getMonthKey(now)
    const lastDayOfCurrentMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()

    const dueCandidates = await prisma.wallet.findMany({
        where: {
            userId,
            salaryEnabled: true,
            salaryAutoCredit: true,
            salaryAmount: { gt: 0 },
            salaryDay: { not: null },
            OR: [
                { lastSalaryCreditedMonth: null },
                { lastSalaryCreditedMonth: { not: currentMonthKey } },
            ],
        },
        select: {
            id: true,
            name: true,
            salaryDay: true,
        },
    })

    const creditedList: Array<{
        walletId: string
        walletName: string
        amount: number
        monthKey: string
    }> = []

    for (const wallet of dueCandidates) {
        if (!wallet.salaryDay) continue
        const effectiveDay = Math.min(Math.max(1, wallet.salaryDay), lastDayOfCurrentMonth)
        if (now.getDate() < effectiveDay) continue

        try {
            const clampedDate = getClampedPaydayDate(now.getFullYear(), now.getMonth(), wallet.salaryDay)
            const safeDate = clampedDate > now ? now : clampedDate
            const result = await creditSalaryForWallet(wallet.id, userId, {
                monthKey: currentMonthKey,
                customDate: safeDate,
            })
            if (result.credited) {
                creditedList.push({
                    walletId: result.walletId,
                    walletName: result.walletName,
                    amount: result.amount,
                    monthKey: result.monthKey,
                })
            }
        } catch (err) {
            console.error(`Failed auto-crediting salary for wallet ${wallet.id}:`, err)
        }
    }

    return creditedList
}
