import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

function parseMonthParam(monthParam: string | null): { year: number; monthIndex: number; monthKey: string } {
    const now = new Date()
    if (monthParam && /^\d{4}-\d{2}/.test(monthParam)) {
        const [yStr, mStr] = monthParam.split('-')
        const y = parseInt(yStr, 10)
        const m = parseInt(mStr, 10)
        if (!Number.isNaN(y) && !Number.isNaN(m) && m >= 1 && m <= 12) {
            return {
                year: y,
                monthIndex: m - 1,
                monthKey: `${y}-${String(m).padStart(2, '0')}`,
            }
        }
    }
    return {
        year: now.getFullYear(),
        monthIndex: now.getMonth(),
        monthKey: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
    }
}

function getBudgetQueryBounds(year: number, monthIndex: number) {
    // Budget.month may be saved as UTC midnight (from /api/budgets) or local midnight (from /api/transactions)
    const start = new Date(Date.UTC(year, monthIndex, 1) - 14 * 3600 * 1000)
    const end = new Date(Date.UTC(year, monthIndex, 2))
    return { start, end }
}

function isDebtRepaymentTx(tx: {
    description: string | null
    category?: { isDebtPayment?: boolean | null } | null
}): boolean {
    const desc = tx.description || ''
    if (
        desc.startsWith('Bayar Cicilan Utang:') ||
        desc.startsWith('Pelunasan Utang:') ||
        desc.startsWith('Bayar PayLater')
    ) {
        return true
    }
    if (tx.category?.isDebtPayment && !desc.startsWith('Piutang:')) {
        return true
    }
    return false
}

function isSameBudgetMonth(budgetDate: Date, year: number, monthIndex: number): boolean {
    const { start, end } = getBudgetQueryBounds(year, monthIndex)
    const t = budgetDate.getTime()
    return t >= start.getTime() && t < end.getTime()
}

export async function GET(request: Request) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }
        const userId = session.user.id

        const { searchParams } = new URL(request.url)
        const { year, monthIndex, monthKey } = parseMonthParam(searchParams.get('month'))

        const now = new Date()
        const txStart = new Date(year, monthIndex, 1, 0, 0, 0, 0)
        const txEnd = new Date(year, monthIndex + 1, 1, 0, 0, 0, 0)
        const { start: budgetRangeStart, end: budgetRangeEnd } = getBudgetQueryBounds(year, monthIndex)

        // 6-month window bounds for batched trend calculation
        const trendStartDate = new Date(year, monthIndex - 5, 1, 0, 0, 0, 0)

        const [
            userDb,
            wallets,
            monthTransactions,
            monthBudgets,
            pastRecurringBudgets,
            debts,
            trendTransactions,
            allTrendBudgets,
        ] = await Promise.all([
            prisma.user.findUnique({
                where: { id: userId },
                select: { monthlyIncome: true, paydayDate: true, currency: true },
            }),
            prisma.wallet.findMany({
                where: { userId },
                orderBy: { createdAt: 'asc' },
                include: {
                    transactionsFrom: {
                        where: { date: { gt: now } },
                        select: { amount: true, type: true },
                    },
                    transactionsTo: {
                        where: { date: { gt: now } },
                        select: { amount: true, type: true },
                    },
                },
            }),
            prisma.transaction.findMany({
                where: {
                    userId,
                    type: { in: ['income', 'expense'] },
                    date: { gte: txStart, lt: txEnd },
                },
                include: {
                    category: {
                        select: { id: true, name: true, color: true, isDebtPayment: true },
                    },
                    wallet: {
                        select: { id: true, name: true },
                    },
                },
                orderBy: { date: 'desc' },
            }),
            prisma.budget.findMany({
                where: {
                    userId,
                    amount: { gt: 0 },
                    month: { gte: budgetRangeStart, lt: budgetRangeEnd },
                },
                include: {
                    category: {
                        select: { id: true, name: true, icon: true, color: true },
                    },
                },
                orderBy: { category: { name: 'asc' } },
            }),
            prisma.budget.findMany({
                where: {
                    userId,
                    isRecurring: true,
                    amount: { gt: 0 },
                    month: { lt: budgetRangeStart },
                },
                include: {
                    category: {
                        select: { id: true, name: true, icon: true, color: true },
                    },
                },
                orderBy: { month: 'desc' },
            }),
            prisma.debt.findMany({
                where: { userId, debtType: 'debt' },
                orderBy: { createdAt: 'desc' },
            }),
            prisma.transaction.findMany({
                where: {
                    userId,
                    type: { in: ['income', 'expense'] },
                    date: { gte: trendStartDate, lt: txEnd },
                },
                select: {
                    amount: true,
                    type: true,
                    categoryId: true,
                    date: true,
                    description: true,
                    category: { select: { isDebtPayment: true } },
                },
            }),
            prisma.budget.findMany({
                where: {
                    userId,
                    amount: { gt: 0 },
                    month: { lt: budgetRangeEnd },
                },
                select: {
                    categoryId: true,
                    amount: true,
                    month: true,
                    isRecurring: true,
                },
                orderBy: { month: 'desc' },
            }),
        ])

        // 1. Wallet balances & scheduled salary income
        let totalWalletBalance = 0
        let scheduledSalaryIncome = 0
        let salaryWalletsCount = 0

        wallets.forEach((wallet) => {
            let futureNet = 0
            wallet.transactionsFrom.forEach((t) => {
                if (t.type === 'income') futureNet += t.amount
                if (t.type === 'expense' || t.type === 'transfer') futureNet -= t.amount
            })
            wallet.transactionsTo.forEach((t) => {
                if (t.type === 'transfer') futureNet += t.amount
            })
            totalWalletBalance += wallet.balance - futureNet
            if (wallet.salaryEnabled && (wallet.salaryAmount || 0) > 0) {
                scheduledSalaryIncome += wallet.salaryAmount || 0
                salaryWalletsCount++
            }
        })

        // 2. Deduplicate budgets & project missing recurring budgets (read-only)
        const budgetByCategory = new Map<
            string,
            {
                id: string
                categoryId: string
                categoryName: string
                categoryColor: string
                amount: number
                spent: number
                remaining: number
                overrun: number
                dueDate: string | null
                isRecurring: boolean
                isProjectedRecurring: boolean
                isPaid: boolean
            }
        >()

        for (const b of monthBudgets) {
            if (!budgetByCategory.has(b.categoryId)) {
                budgetByCategory.set(b.categoryId, {
                    id: b.id,
                    categoryId: b.categoryId,
                    categoryName: b.category.name,
                    categoryColor: b.category.color,
                    amount: b.amount,
                    spent: 0,
                    remaining: b.amount,
                    overrun: 0,
                    dueDate: b.dueDate ? b.dueDate.toISOString() : null,
                    isRecurring: b.isRecurring,
                    isProjectedRecurring: false,
                    isPaid: false,
                })
            }
        }

        for (const past of pastRecurringBudgets) {
            if (!budgetByCategory.has(past.categoryId)) {
                let projectedDueDate: string | null = null
                if (past.dueDate) {
                    const d = new Date(past.dueDate)
                    const lastDay = new Date(year, monthIndex + 1, 0).getDate()
                    const clampedDay = Math.min(d.getDate(), lastDay)
                    projectedDueDate = new Date(year, monthIndex, clampedDay).toISOString()
                }
                budgetByCategory.set(past.categoryId, {
                    id: `projected-${past.id}`,
                    categoryId: past.categoryId,
                    categoryName: past.category.name,
                    categoryColor: past.category.color,
                    amount: past.amount,
                    spent: 0,
                    remaining: past.amount,
                    overrun: 0,
                    dueDate: projectedDueDate,
                    isRecurring: true,
                    isProjectedRecurring: true,
                    isPaid: false,
                })
            }
        }

        // 3. Classify transactions for selected month
        let actualMonthlyIncome = 0
        let totalActualExpenses = 0
        let debtPaidThisMonth = 0
        let budgetSpentThisMonth = 0
        let otherActualExpenses = 0

        const spentPerCategory = new Map<string, number>()
        const expenseCategoryAgg = new Map<string, { categoryId: string | null; name: string; color: string; amount: number; count: number }>()

        for (const tx of monthTransactions) {
            if (tx.type === 'income') {
                actualMonthlyIncome += tx.amount
                continue
            }

            // Expense transaction
            totalActualExpenses += tx.amount

            if (tx.categoryId) {
                spentPerCategory.set(tx.categoryId, (spentPerCategory.get(tx.categoryId) || 0) + tx.amount)
            }

            const catKey = tx.categoryId || 'uncategorized'
            const existingAgg = expenseCategoryAgg.get(catKey)
            if (existingAgg) {
                existingAgg.amount += tx.amount
                existingAgg.count += 1
            } else {
                expenseCategoryAgg.set(catKey, {
                    categoryId: tx.categoryId,
                    name: tx.category?.name || 'Tanpa Kategori',
                    color: tx.category?.color || '#94A3B8',
                    amount: tx.amount,
                    count: 1,
                })
            }

            if (isDebtRepaymentTx(tx)) {
                debtPaidThisMonth += tx.amount
            } else if (tx.categoryId && budgetByCategory.has(tx.categoryId)) {
                budgetSpentThisMonth += tx.amount
            } else {
                otherActualExpenses += tx.amount
            }
        }

        const budgetItems = Array.from(budgetByCategory.values()).map((b) => {
            const liveSpent = spentPerCategory.get(b.categoryId) || 0
            const remaining = Math.max(0, b.amount - liveSpent)
            const overrun = Math.max(0, liveSpent - b.amount)
            return {
                ...b,
                spent: liveSpent,
                remaining,
                overrun,
                isPaid: liveSpent >= b.amount,
            }
        })

        const totalBudgetAmount = budgetItems.reduce((s, b) => s + b.amount, 0)
        const totalBudgetSpent = budgetItems.reduce((s, b) => s + b.spent, 0)
        const totalBudgetRemaining = budgetItems.reduce((s, b) => s + b.remaining, 0)
        const totalBudgetOverrun = budgetItems.reduce((s, b) => s + b.overrun, 0)

        // 4. Active debts & monthly installments
        const activeDebts = debts.filter((d) => d.remainingAmount > 0)
        const debtItems = activeDebts.map((d) => {
            const effectiveMonthlyPayment = Math.min(d.monthlyPayment, d.remainingAmount)
            const paidThisMonth = monthTransactions
                .filter((tx) => {
                    if (tx.type !== 'expense') return false
                    const desc = tx.description || ''
                    if (
                        desc === `Bayar Cicilan Utang: ${d.name}` ||
                        desc === `Pelunasan Utang: ${d.name}`
                    ) {
                        return true
                    }
                    if (desc.startsWith('Bayar PayLater') && desc.includes(`: ${d.name} [`)) {
                        return true
                    }
                    return false
                })
                .reduce((s, tx) => s + tx.amount, 0)
            const remainingThisMonth = Math.max(0, effectiveMonthlyPayment - paidThisMonth)
            return {
                id: d.id,
                name: d.name,
                type: d.type,
                provider: d.provider,
                paymentScheme: d.paymentScheme,
                tenorMonths: d.tenorMonths,
                paidInstallments: d.paidInstallments,
                totalAmount: d.totalAmount,
                remainingAmount: d.remainingAmount,
                monthlyPayment: d.monthlyPayment,
                effectiveMonthlyPayment,
                paidThisMonth,
                remainingThisMonth,
                interestRate: d.interestRate,
                dueDate: d.dueDate ? d.dueDate.toISOString() : null,
                isPaidThisMonth: remainingThisMonth === 0 && effectiveMonthlyPayment > 0,
            }
        })

        const totalMonthlyDebtObligation = debtItems.reduce((s, d) => s + d.effectiveMonthlyPayment, 0)
        const totalUnpaidMonthlyDebt = debtItems.reduce((s, d) => s + d.remainingThisMonth, 0)
        const totalRemainingDebtPrincipal = debtItems.reduce((s, d) => s + d.remainingAmount, 0)
        const paylaterItems = debtItems.filter((d) => d.type === 'paylater')
        const paylaterCount = paylaterItems.length
        const totalPayLaterRemaining = paylaterItems.reduce((s, d) => s + d.remainingAmount, 0)
        const totalPayLaterMonthly = paylaterItems.reduce((s, d) => s + d.effectiveMonthlyPayment, 0)

        // 5. Final accumulation metrics
        const remainingObligations = totalBudgetRemaining + totalUnpaidMonthlyDebt
        const projectedMonthlyTotal = totalActualExpenses + remainingObligations
        const grossAccumulationTotal = totalActualExpenses + totalBudgetAmount + totalMonthlyDebtObligation

        const configuredMonthlyIncome = userDb?.monthlyIncome || 0
        let referenceIncome = 0
        let referenceIncomeSource: 'actual' | 'salary' | 'profile' | 'none' = 'none'
        if (actualMonthlyIncome > 0) {
            referenceIncome = actualMonthlyIncome
            referenceIncomeSource = 'actual'
        } else if (scheduledSalaryIncome > 0) {
            referenceIncome = scheduledSalaryIncome
            referenceIncomeSource = 'salary'
        } else if (configuredMonthlyIncome > 0) {
            referenceIncome = configuredMonthlyIncome
            referenceIncomeSource = 'profile'
        }

        const projectedSurplus = referenceIncome - projectedMonthlyTotal
        const burdenRatio = referenceIncome > 0 ? (projectedMonthlyTotal / referenceIncome) * 100 : 0
        const walletAfterObligations = totalWalletBalance - remainingObligations

        // 6. 6-month trend using batched data
        const trend6Months = []
        for (let i = 5; i >= 0; i--) {
            const d = new Date(year, monthIndex - i, 1)
            const tYear = d.getFullYear()
            const tMonth = d.getMonth()
            const tStart = new Date(tYear, tMonth, 1, 0, 0, 0, 0)
            const tEnd = new Date(tYear, tMonth + 1, 1, 0, 0, 0, 0)
            const tKey = `${tYear}-${String(tMonth + 1).padStart(2, '0')}`
            const tLabel = d.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' })

            const mTxs = trendTransactions.filter((t) => t.date >= tStart && t.date < tEnd)
            const mIncome = mTxs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
            const mActualExpenses = mTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)

            // Budgets for that month (explicit or projected recurring up to that month)
            const { end: mBudgetEnd } = getBudgetQueryBounds(tYear, tMonth)
            const mBudgetCatMap = new Map<string, number>()

            for (const b of allTrendBudgets) {
                if (isSameBudgetMonth(b.month, tYear, tMonth) && !mBudgetCatMap.has(b.categoryId)) {
                    mBudgetCatMap.set(b.categoryId, b.amount)
                }
            }
            for (const b of allTrendBudgets) {
                if (b.isRecurring && b.month < mBudgetEnd && !mBudgetCatMap.has(b.categoryId)) {
                    mBudgetCatMap.set(b.categoryId, b.amount)
                }
            }

            let mBudgetRemaining = 0
            let mBudgetTarget = 0
            for (const [catId, bAmount] of mBudgetCatMap.entries()) {
                mBudgetTarget += bAmount
                const catSpent = mTxs
                    .filter((t) => t.type === 'expense' && t.categoryId === catId)
                    .reduce((s, t) => s + t.amount, 0)
                mBudgetRemaining += Math.max(0, bAmount - catSpent)
            }

            // Debt payments for that month (using active debts as baseline minus actual debt payments in that month)
            const mDebtPaid = mTxs
                .filter((t) => t.type === 'expense' && isDebtRepaymentTx(t))
                .reduce((s, t) => s + t.amount, 0)
            const mUnpaidDebt = Math.max(0, totalMonthlyDebtObligation - mDebtPaid)
            const mProjectedTotal = mActualExpenses + mBudgetRemaining + mUnpaidDebt

            trend6Months.push({
                month: tLabel,
                monthKey: tKey,
                income: mIncome,
                actualExpenses: mActualExpenses,
                budgetTarget: mBudgetTarget,
                budgetRemaining: mBudgetRemaining,
                debtObligation: totalMonthlyDebtObligation,
                unpaidDebt: mUnpaidDebt,
                projectedTotal: mProjectedTotal,
            })
        }

        const expensesByCategory = Array.from(expenseCategoryAgg.values()).sort((a, b) => b.amount - a.amount)

        const monthLabel = new Date(year, monthIndex, 1).toLocaleDateString('id-ID', {
            month: 'long',
            year: 'numeric',
        })

        return NextResponse.json({
            month: monthKey,
            monthLabel,
            summary: {
                totalActualExpenses,
                budgetSpentThisMonth,
                debtPaidThisMonth,
                otherActualExpenses,
                totalBudgetAmount,
                totalBudgetSpent,
                totalBudgetRemaining,
                totalBudgetOverrun,
                totalMonthlyDebtObligation,
                totalUnpaidMonthlyDebt,
                totalRemainingDebtPrincipal,
                paylaterCount,
                totalPayLaterRemaining,
                totalPayLaterMonthly,
                remainingObligations,
                projectedMonthlyTotal,
                grossAccumulationTotal,
                actualMonthlyIncome,
                scheduledSalaryIncome,
                salaryWalletsCount,
                configuredMonthlyIncome,
                referenceIncome,
                referenceIncomeSource,
                projectedSurplus,
                burdenRatio,
                totalWalletBalance,
                walletAfterObligations,
                activeBudgetsCount: budgetItems.filter((b) => !b.isPaid).length,
                totalBudgetsCount: budgetItems.length,
                activeDebtsCount: debtItems.length,
            },
            budgets: budgetItems,
            debts: debtItems,
            expensesByCategory,
            trend6Months,
        })
    } catch (error) {
        console.error('Error calculating expense accumulation:', error)
        return NextResponse.json(
            { error: 'Gagal menghitung akumulasi pengeluaran bulanan' },
            { status: 500 }
        )
    }
}
