import { Prisma } from '@prisma/client'

export interface CategoryLookupOptions {
    name: string
    type: 'income' | 'expense'
    color: string
    icon?: string
    isDebtPayment?: boolean
}

export async function getOrCreateCategory(
    tx: Prisma.TransactionClient,
    userId: string,
    opts: CategoryLookupOptions
): Promise<string> {
    const existing = await tx.category.findFirst({
        where: { userId, name: opts.name, type: opts.type },
        select: { id: true },
    })
    if (existing) return existing.id

    const created = await tx.category.create({
        data: {
            userId,
            name: opts.name,
            type: opts.type,
            color: opts.color,
            icon: opts.icon || null,
            isDebtPayment: opts.type === 'expense' ? Boolean(opts.isDebtPayment) : false,
        },
        select: { id: true },
    })
    return created.id
}

export async function syncBudgetSpentForExpense(
    tx: Prisma.TransactionClient,
    userId: string,
    categoryId: string,
    amount: number,
    txDate: Date
): Promise<void> {
    if (amount <= 0 || !categoryId) return
    const year = txDate.getFullYear()
    const monthIndex = txDate.getMonth()
    const startBound = new Date(Date.UTC(year, monthIndex, 1) - 14 * 3600 * 1000)
    const endBound = new Date(Date.UTC(year, monthIndex, 2))

    await tx.budget.updateMany({
        where: {
            userId,
            categoryId,
            month: { gte: startBound, lt: endBound },
        },
        data: {
            spent: { increment: amount },
        },
    })
}

export function computeCurrentWalletBalance(wallet: {
    balance: number
    transactionsFrom: { amount: number; type: string }[]
    transactionsTo: { amount: number; type: string }[]
}): number {
    let futureNet = 0
    wallet.transactionsFrom.forEach((t) => {
        if (t.type === 'income') futureNet += t.amount
        if (t.type === 'expense' || t.type === 'transfer') futureNet -= t.amount
    })
    wallet.transactionsTo.forEach((t) => {
        if (t.type === 'transfer') futureNet += t.amount
    })
    return wallet.balance - futureNet
}

export function getNextMonthlyDueDate(billingDay: number, fromDate: Date = new Date()): Date {
    const safeDay = Math.min(31, Math.max(1, Math.round(billingDay)))
    const year = fromDate.getFullYear()
    const month = fromDate.getMonth()

    const lastDayThisMonth = new Date(year, month + 1, 0).getDate()
    const candidateThisMonth = new Date(year, month, Math.min(safeDay, lastDayThisMonth), 12, 0, 0, 0)

    if (candidateThisMonth.getTime() >= fromDate.getTime()) {
        return candidateThisMonth
    }

    const nextMonthDate = new Date(year, month + 1, 1)
    const lastDayNextMonth = new Date(nextMonthDate.getFullYear(), nextMonthDate.getMonth() + 1, 0).getDate()
    return new Date(
        nextMonthDate.getFullYear(),
        nextMonthDate.getMonth(),
        Math.min(safeDay, lastDayNextMonth),
        12,
        0,
        0,
        0
    )
}

export function advanceDueDateByOneMonth(
    currentDueDate: Date | null,
    billingDay?: number | null
): Date {
    const base = currentDueDate ? new Date(currentDueDate) : new Date()
    const targetDay = billingDay ? Math.min(31, Math.max(1, billingDay)) : base.getDate()
    const nextMonth = new Date(base.getFullYear(), base.getMonth() + 1, 1)
    const lastDay = new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate()
    return new Date(nextMonth.getFullYear(), nextMonth.getMonth(), Math.min(targetDay, lastDay), 12, 0, 0, 0)
}
