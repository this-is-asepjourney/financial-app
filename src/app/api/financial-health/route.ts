import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import {
    calculateFinHealthScore,
    diagnoseFinancialHealth,
    FinancialData,
} from '@/lib/financial-calculation'
import { processDueSalariesForUser } from '@/lib/salary-service'
import { computeCurrentWalletBalance } from '@/lib/wallet-sync'

const needsKeywords = [
    'makanan',
    'listrik',
    'air',
    'transportasi',
    'kesehatan',
    'tempat tinggal',
    'asuransi',
    'pendidikan',
    'tagihan',
    'kebutuhan',
    'pulsa',
    'kuota',
    'bensin',
    'kost',
    'sewa',
]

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

export async function GET(_request: Request) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const userId = session.user.id

        // 0. Ensure scheduled salary auto-credit runs before evaluating health
        await processDueSalariesForUser(userId).catch((err) =>
            console.error('Auto-salary check failed during financial health:', err)
        )

        const now = new Date()
        const year = now.getFullYear()
        const monthIndex = now.getMonth()
        const monthStartLocal = new Date(year, monthIndex, 1, 0, 0, 0, 0)
        const monthEndLocal = new Date(year, monthIndex + 1, 1, 0, 0, 0, 0)
        const budgetRangeStart = new Date(Date.UTC(year, monthIndex, 1) - 14 * 3600 * 1000)
        const budgetRangeEnd = new Date(Date.UTC(year, monthIndex, 2))
        const threeMonthsAgo = new Date(year, monthIndex - 2, 1, 0, 0, 0, 0)
        const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)

        const [
            userDb,
            wallets,
            monthTransactions,
            past3MonthsExpenses,
            debts,
            investments,
            monthBudgets,
            pastRecurringBudgets,
            goals,
            incomeSources,
        ] = await Promise.all([
            prisma.user.findUnique({
                where: { id: userId },
                select: { paydayDate: true, monthlyIncome: true },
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
                    date: { gte: monthStartLocal, lt: monthEndLocal },
                },
                include: {
                    category: {
                        select: { id: true, name: true, isDebtPayment: true },
                    },
                },
            }),
            prisma.transaction.aggregate({
                where: {
                    userId,
                    type: 'expense',
                    date: { gte: threeMonthsAgo, lt: monthEndLocal },
                },
                _sum: { amount: true },
            }),
            prisma.debt.findMany({ where: { userId } }),
            prisma.investment.findMany({ where: { userId } }),
            prisma.budget.findMany({
                where: {
                    userId,
                    amount: { gt: 0 },
                    month: { gte: budgetRangeStart, lt: budgetRangeEnd },
                },
                include: {
                    category: { select: { id: true, name: true } },
                },
            }),
            prisma.budget.findMany({
                where: {
                    userId,
                    isRecurring: true,
                    amount: { gt: 0 },
                    month: { lt: budgetRangeStart },
                },
                include: {
                    category: { select: { id: true, name: true } },
                },
                orderBy: { month: 'desc' },
            }),
            prisma.financialGoal.findMany({ where: { userId } }),
            prisma.incomeSource.findMany({ where: { userId } }),
        ])

        // 1. Wallets breakdown + salary schedule
        let totalWalletBalance = 0
        let emergencyFundBalance = 0
        let tabunganBalance = 0
        let operasionalBalance = 0
        let investasiLiquid = 0
        let bisnisBalance = 0
        let scheduledSalaryIncome = 0
        let primarySalaryDay: number | null = null
        let hasEmergencyWallet = false
        let hasSavingsWallet = false
        let hasSalaryWallet = false

        wallets.forEach((wallet) => {
            const currentBalance = computeCurrentWalletBalance(wallet)
            totalWalletBalance += currentBalance

            if (wallet.purpose === 'darurat') {
                emergencyFundBalance += currentBalance
                hasEmergencyWallet = true
            } else if (wallet.purpose === 'tabungan') {
                tabunganBalance += currentBalance
                hasSavingsWallet = true
            } else if (wallet.purpose === 'investasi') {
                investasiLiquid += currentBalance
            } else if (wallet.purpose === 'bisnis') {
                bisnisBalance += currentBalance
            } else {
                operasionalBalance += currentBalance
            }

            if (wallet.salaryEnabled && (wallet.salaryAmount || 0) > 0) {
                scheduledSalaryIncome += wallet.salaryAmount || 0
                hasSalaryWallet = true
                if (!primarySalaryDay && wallet.salaryDay) {
                    primarySalaryDay = wallet.salaryDay
                }
            }
        })

        // 2. Income Sources total
        let incomeSourceTotal = 0
        for (const source of incomeSources) {
            if (source.frequency === 'daily') incomeSourceTotal += source.amount * 30
            else if (source.frequency === 'weekly') incomeSourceTotal += source.amount * 4
            else if (source.frequency === 'monthly') incomeSourceTotal += source.amount
            else if (source.frequency === 'yearly' || source.frequency === 'irregular') {
                incomeSourceTotal += source.amount / 12
            }
        }

        // 3. Monthly Income & Expenses classification
        let actualMonthlyIncome = 0
        let monthlyExpenseAmount = 0
        let needsExpenses = 0
        let wantsExpenses = 0
        let insurancePayments = 0
        let retirementPayments = 0
        let topWantsCategory = { name: '', amount: 0 }
        let topNeedsCategory = { name: '', amount: 0 }

        const spentPerCategory = new Map<string, number>()
        const catMetaMap = new Map<string, { name: string; isDebtPayment: boolean }>()

        const debtKeywords = ['hutang', 'utang', 'cicilan', 'kredit', 'pinjaman', 'paylater']
        const insuranceKeywords = ['asuransi', 'bpjs']
        const retirementKeywords = ['pensiun', 'hari tua', 'jht']

        for (const tx of monthTransactions) {
            if (tx.type === 'income') {
                actualMonthlyIncome += tx.amount
                continue
            }

            monthlyExpenseAmount += tx.amount
            if (tx.categoryId) {
                spentPerCategory.set(tx.categoryId, (spentPerCategory.get(tx.categoryId) || 0) + tx.amount)
                if (tx.category) {
                    catMetaMap.set(tx.categoryId, {
                        name: tx.category.name,
                        isDebtPayment: tx.category.isDebtPayment,
                    })
                }
            }
        }

        let txDebtPaymentsFallback = 0
        for (const [catId, amount] of spentPerCategory.entries()) {
            const meta = catMetaMap.get(catId)
            const catName = meta?.name || 'Lainnya'
            const nameLower = catName.toLowerCase()
            const isNeed = needsKeywords.some((k) => nameLower.includes(k))
            const isDebtCat = meta?.isDebtPayment || debtKeywords.some((k) => nameLower.includes(k))
            const isInsurance = insuranceKeywords.some((k) => nameLower.includes(k))
            const isRetirement = retirementKeywords.some((k) => nameLower.includes(k))

            if (isDebtCat) txDebtPaymentsFallback += amount
            if (isInsurance) insurancePayments += amount
            if (isRetirement) retirementPayments += amount

            if (isNeed || isDebtCat || isInsurance) {
                needsExpenses += amount
                if (amount > topNeedsCategory.amount) {
                    topNeedsCategory = { name: catName, amount }
                }
            } else {
                wantsExpenses += amount
                if (amount > topWantsCategory.amount) {
                    topWantsCategory = { name: catName, amount }
                }
            }
        }

        if (spentPerCategory.size === 0 && monthlyExpenseAmount > 0) {
            needsExpenses = monthlyExpenseAmount * 0.6
            wantsExpenses = monthlyExpenseAmount * 0.4
        }

        // 4. Budgets (current month + read-only projected recurring)
        const budgetByCat = new Map<string, { amount: number; spent: number; categoryName: string }>()
        for (const b of monthBudgets) {
            if (!budgetByCat.has(b.categoryId)) {
                budgetByCat.set(b.categoryId, {
                    amount: b.amount,
                    spent: spentPerCategory.get(b.categoryId) || 0,
                    categoryName: b.category.name,
                })
            }
        }
        for (const past of pastRecurringBudgets) {
            if (!budgetByCat.has(past.categoryId)) {
                budgetByCat.set(past.categoryId, {
                    amount: past.amount,
                    spent: spentPerCategory.get(past.categoryId) || 0,
                    categoryName: past.category.name,
                })
            }
        }

        const budgetsList = Array.from(budgetByCat.values())
        const unpaidBudgetObligations = budgetsList.reduce(
            (s, b) => s + Math.max(0, b.amount - b.spent),
            0
        )
        const overBudgetCategories = budgetsList
            .filter((b) => b.spent > b.amount)
            .map((b) => ({
                name: b.categoryName,
                budget: b.amount,
                spent: b.spent,
                overrun: b.spent - b.amount,
            }))
            .sort((a, b) => b.overrun - a.overrun)

        // 5. Debts, PayLater, & Receivables
        const activeDebts = debts.filter((d) => d.debtType === 'debt' && d.remainingAmount > 0)
        const activeReceivables = debts.filter((d) => d.debtType === 'receivable' && d.remainingAmount > 0)

        let totalDebtAmount = 0
        let monthlyDebtPayments = 0
        let creditCardDebt = 0
        let paylaterRemaining = 0
        let paylaterMonthlyPayment = 0
        let paylaterCount = 0
        let overdueDebtsCount = 0
        let unpaidDebtObligations = 0
        const limitByProvider = new Map<string, number>()
        const upcomingDueDebts: { name: string; type: string; provider?: string | null; remainingAmount: number; dueDate: string }[] = []

        for (const d of activeDebts) {
            const effMonthly = Math.min(d.monthlyPayment, d.remainingAmount)
            totalDebtAmount += d.remainingAmount
            monthlyDebtPayments += effMonthly

            if (d.type === 'kartu_kredit') {
                creditCardDebt += d.remainingAmount
            }
            if (d.type === 'paylater') {
                paylaterRemaining += d.remainingAmount
                paylaterMonthlyPayment += effMonthly
                paylaterCount++
                if (d.creditLimit && d.creditLimit > 0) {
                    const key = (d.provider || d.name).toLowerCase()
                    limitByProvider.set(key, Math.max(limitByProvider.get(key) || 0, d.creditLimit))
                }
            }

            const paidThisMonth = monthTransactions
                .filter((tx) => {
                    if (tx.type !== 'expense' || !isDebtRepaymentTx(tx)) return false
                    const desc = tx.description || ''
                    return (
                        desc === `Bayar Cicilan Utang: ${d.name}` ||
                        desc === `Pelunasan Utang: ${d.name}` ||
                        (desc.startsWith('Bayar PayLater') && desc.includes(`: ${d.name} [`))
                    )
                })
                .reduce((s, tx) => s + tx.amount, 0)

            unpaidDebtObligations += Math.max(0, effMonthly - paidThisMonth)

            if (d.dueDate) {
                if (d.dueDate.getTime() < now.getTime()) {
                    overdueDebtsCount++
                }
                if (d.dueDate.getTime() <= sevenDaysFromNow.getTime()) {
                    upcomingDueDebts.push({
                        name: d.name,
                        type: d.type,
                        provider: d.provider,
                        remainingAmount: d.remainingAmount,
                        dueDate: d.dueDate.toISOString(),
                    })
                }
            }
        }

        if (activeDebts.length === 0 && txDebtPaymentsFallback > 0) {
            monthlyDebtPayments = txDebtPaymentsFallback
        }

        const paylaterCreditLimit = Array.from(limitByProvider.values()).reduce((s, v) => s + v, 0)
        const receivablesTotal = activeReceivables.reduce((s, r) => s + r.remainingAmount, 0)

        // 6. Investments & Goals
        const portfolioInvestments = investments.reduce((s, inv) => s + (inv.currentValue ?? inv.amount), 0)
        const totalInvestments = portfolioInvestments + investasiLiquid
        const totalAssets = totalWalletBalance + portfolioInvestments
        const netWorth = totalAssets + receivablesTotal - totalDebtAmount

        const activeGoals = goals.filter((g) => g.status === 'active')
        const goalsTotalTarget = activeGoals.reduce((s, g) => s + g.targetAmount, 0)
        const goalsTotalCurrent = activeGoals.reduce((s, g) => s + g.currentAmount, 0)

        // 7. Effective Monthly Income & Outflow
        const effectiveMonthlyIncome =
            actualMonthlyIncome > 0
                ? actualMonthlyIncome
                : scheduledSalaryIncome > 0
                    ? scheduledSalaryIncome
                    : incomeSourceTotal > 0
                        ? incomeSourceTotal
                        : userDb?.monthlyIncome || 0

        const paydayDate = primarySalaryDay || userDb?.paydayDate || 1
        const past3MonthsExpenseAmount = past3MonthsExpenses._sum.amount || 0
        const avgMonthlyExpenses = past3MonthsExpenseAmount / 3
        const projectedMonthlyOutflow =
            monthlyExpenseAmount + unpaidBudgetObligations + unpaidDebtObligations

        const financialData: FinancialData = {
            monthlyIncome: effectiveMonthlyIncome,
            monthlyExpenses: monthlyExpenseAmount,
            needsExpenses,
            wantsExpenses,
            totalSavings: tabunganBalance + portfolioInvestments,
            emergencyFund: emergencyFundBalance,
            monthlySavings: effectiveMonthlyIncome - projectedMonthlyOutflow,
            totalDebt: totalDebtAmount,
            monthlyDebtPayments,
            creditCardDebt,
            totalAssets,
            investments: totalInvestments,
            retirementSavings: retirementPayments,
            hasHealthInsurance: insurancePayments > 0,
            hasLifeInsurance: false,
            hasDisabilityInsurance: false,
            hasBudget: budgetsList.length > 0,
            hasFinancialPlan: activeGoals.length > 0 || budgetsList.length > 0,
            hasRetirementPlan: retirementPayments > 0,
            hasWill: false,
            budgets: budgetsList,
            avgMonthlyExpenses,
            paydayDate,
            topWantsCategory,
            topNeedsCategory,
            // Synchronized extended metrics
            totalWalletBalance,
            operasionalBalance,
            tabunganBalance,
            bisnisBalance,
            scheduledSalaryIncome,
            actualMonthlyIncome,
            incomeSourceTotal,
            projectedMonthlyOutflow,
            unpaidBudgetObligations,
            unpaidDebtObligations,
            paylaterRemaining,
            paylaterMonthlyPayment,
            paylaterCount,
            paylaterCreditLimit,
            overdueDebtsCount,
            activeDebtsCount: activeDebts.length,
            goalsTotalTarget,
            goalsTotalCurrent,
            activeGoalsCount: activeGoals.length,
            receivablesTotal,
            netWorth,
            overBudgetCategories,
            upcomingDueDebts,
            walletsCount: wallets.length,
            hasEmergencyWallet,
            hasSavingsWallet,
            hasSalaryWallet,
        }

        const healthScore = calculateFinHealthScore(financialData)
        const diagnosis = diagnoseFinancialHealth(financialData, healthScore)

        const dbMonthStart = new Date(year, monthIndex, 1)
        await prisma.financialHealth.upsert({
            where: {
                userId_month: { userId, month: dbMonthStart },
            },
            create: {
                userId,
                month: dbMonthStart,
                totalIncome: effectiveMonthlyIncome,
                totalExpenses: monthlyExpenseAmount,
                totalSavings: financialData.totalSavings,
                savingsRate: healthScore.savingsRate.value,
                emergencyFundMonths: healthScore.emergencyFund.value,
                debtToIncomeRatio: healthScore.dti.value,
                financialScore: healthScore.overallScore,
            },
            update: {
                totalIncome: effectiveMonthlyIncome,
                totalExpenses: monthlyExpenseAmount,
                totalSavings: financialData.totalSavings,
                savingsRate: healthScore.savingsRate.value,
                emergencyFundMonths: healthScore.emergencyFund.value,
                debtToIncomeRatio: healthScore.dti.value,
                financialScore: healthScore.overallScore,
            },
        })

        return NextResponse.json({
            health: healthScore,
            financialData,
            diagnosis,
            syncSummary: {
                walletsCount: wallets.length,
                budgetsCount: budgetsList.length,
                activeDebtsCount: activeDebts.length,
                paylaterCount,
                investmentsCount: investments.length,
                activeGoalsCount: activeGoals.length,
                lastSyncedAt: now.toISOString(),
            },
            methodology: {
                framework: 'Financial Health Network (FinHealth Score®) + Synchronized Wallet Engine',
                dimensions: [
                    'Spend & Cashflow (50/30/20 + Akumulasi Kewajiban)',
                    'Save (Emergency Fund Theory)',
                    'Borrow (DTI & PayLater Exposure)',
                    'Budget & Tagihan Adherence',
                    'Wallet Liquidity Coverage',
                    'Asset & Investment Growth',
                ],
                references: [
                    'Financial Health Network (FHN) - FinHealth Score®',
                    'Elizabeth Warren - 50/30/20 Budgeting Rule',
                    'Dave Ramsey & Suze Orman - Emergency Fund Theory',
                    'Consumer Financial Protection Bureau (CFPB) - DTI Standards',
                ],
            },
        })
    } catch (error) {
        console.error('Error calculating financial health:', error)
        return NextResponse.json(
            { error: 'Gagal menghitung kesehatan finansial' },
            { status: 500 }
        )
    }
}
