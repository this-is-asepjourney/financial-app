'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { formatCurrency } from '@/lib/utils'
import { cn } from '@/lib/utils'
import {
    Calculator,
    TrendingDown,
    CalendarClock,
    CreditCard,
    Wallet,
    ChevronRight,
    Info,
    CheckCircle2,
    AlertTriangle,
    ArrowUpRight,
    Layers,
    Receipt,
    Banknote,
} from 'lucide-react'
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    ResponsiveContainer,
} from 'recharts'

interface BudgetAccumulationItem {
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

interface DebtAccumulationItem {
    id: string
    name: string
    type: string
    totalAmount: number
    remainingAmount: number
    monthlyPayment: number
    effectiveMonthlyPayment: number
    paidThisMonth: number
    remainingThisMonth: number
    interestRate: number | null
    dueDate: string | null
    isPaidThisMonth: boolean
}

interface ExpenseCategoryAgg {
    categoryId: string | null
    name: string
    color: string
    amount: number
    count: number
}

interface TrendMonthItem {
    month: string
    monthKey: string
    income: number
    actualExpenses: number
    budgetTarget: number
    budgetRemaining: number
    debtObligation: number
    unpaidDebt: number
    projectedTotal: number
}

interface AccumulationResponse {
    month: string
    monthLabel: string
    summary: {
        totalActualExpenses: number
        budgetSpentThisMonth: number
        debtPaidThisMonth: number
        otherActualExpenses: number
        totalBudgetAmount: number
        totalBudgetSpent: number
        totalBudgetRemaining: number
        totalBudgetOverrun: number
        totalMonthlyDebtObligation: number
        totalUnpaidMonthlyDebt: number
        totalRemainingDebtPrincipal: number
        remainingObligations: number
        projectedMonthlyTotal: number
        grossAccumulationTotal: number
        actualMonthlyIncome: number
        scheduledSalaryIncome: number
        salaryWalletsCount: number
        configuredMonthlyIncome: number
        referenceIncome: number
        referenceIncomeSource: 'actual' | 'salary' | 'profile' | 'none'
        projectedSurplus: number
        burdenRatio: number
        totalWalletBalance: number
        walletAfterObligations: number
        activeBudgetsCount: number
        totalBudgetsCount: number
        activeDebtsCount: number
    }
    budgets: BudgetAccumulationItem[]
    debts: DebtAccumulationItem[]
    expensesByCategory: ExpenseCategoryAgg[]
    trend6Months: TrendMonthItem[]
}

interface MonthlyExpenseAccumulationProps {
    mode: 'compact' | 'full'
    month?: string
    onMonthChange?: (month: string) => void
    refreshKey?: number
}

function getDefaultMonthKey() {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const TrendTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
        return (
            <div className="bg-background border rounded-lg shadow-lg p-3 text-xs space-y-1">
                <p className="font-semibold mb-1">{label}</p>
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {payload.map((entry: any, idx: number) => (
                    <p key={idx} style={{ color: entry.color }} className="font-medium flex justify-between gap-4">
                        <span>{entry.name}:</span>
                        <span>{formatCurrency(entry.value || 0)}</span>
                    </p>
                ))}
            </div>
        )
    }
    return null
}

export function MonthlyExpenseAccumulation({
    mode,
    month,
    onMonthChange,
    refreshKey = 0,
}: MonthlyExpenseAccumulationProps) {
    const [internalMonth, setInternalMonth] = useState<string>(month || getDefaultMonthKey())
    const activeMonth = month || internalMonth

    const [data, setData] = useState<AccumulationResponse | null>(null)
    const [loading, setLoading] = useState(true)
    const [calcMode, setCalcMode] = useState<'net' | 'gross'>('net')
    const [activeTab, setActiveTab] = useState<'budgets' | 'debts' | 'expenses'>('budgets')

    const fetchAccumulation = useCallback(async () => {
        try {
            setLoading(true)
            const res = await fetch(`/api/reports/expense-accumulation?month=${activeMonth}`, {
                cache: 'no-store',
            })
            if (res.ok) {
                const json: AccumulationResponse = await res.json()
                setData(json)
            }
        } catch (err) {
            console.error('Error fetching expense accumulation:', err)
        } finally {
            setLoading(false)
        }
    }, [activeMonth])

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchAccumulation()
        }, 0)
        return () => clearTimeout(timer)
    }, [fetchAccumulation, refreshKey])

    const handleMonthInputChange = (val: string) => {
        setInternalMonth(val)
        onMonthChange?.(val)
    }

    if (loading && !data) {
        return (
            <Card className="border-slate-200/60 dark:border-slate-800/60 animate-pulse">
                <CardContent className="h-44 bg-muted/20 rounded-xl" />
            </Card>
        )
    }

    if (!data) return null

    const s = data.summary
    const isSurplus = s.projectedSurplus >= 0
    const isWalletSufficient = s.walletAfterObligations >= 0

    // Segmented composition percentages for Net Projected Outflow
    const baseTotal = s.projectedMonthlyTotal > 0 ? s.projectedMonthlyTotal : 1
    const actualPct = Math.min(100, (s.totalActualExpenses / baseTotal) * 100)
    const budgetRemPct = Math.min(100 - actualPct, (s.totalBudgetRemaining / baseTotal) * 100)
    const debtRemPct = Math.max(0, 100 - actualPct - budgetRemPct)

    const incomeSourceLabel =
        s.referenceIncomeSource === 'actual'
            ? 'pemasukan aktual bulan ini'
            : s.referenceIncomeSource === 'salary'
                ? 'jadwal gajian dompet'
                : s.referenceIncomeSource === 'profile'
                    ? 'estimasi pemasukan profil'
                    : 'belum ada acuan pemasukan'

    // ─── COMPACT MODE (Dashboard) ────────────────────────────────────────────
    if (mode === 'compact') {
        return (
            <Card className="shadow-sm border-indigo-200/60 dark:border-indigo-900/50 bg-gradient-to-br from-indigo-50/50 via-white to-rose-50/30 dark:from-indigo-950/20 dark:via-background dark:to-rose-950/10">
                <CardHeader className="pb-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <CardTitle className="text-lg flex items-center gap-2">
                                <div className="p-1.5 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400">
                                    <Calculator className="h-4 w-4" />
                                </div>
                                Akumulasi Pengeluaran Bulanan ({data.monthLabel})
                            </CardTitle>
                            <CardDescription className="mt-1">
                                Pengeluaran aktual + sisa budget &amp; tagihan + cicilan utang bulan ini
                            </CardDescription>
                        </div>
                        <Button variant="outline" size="sm" asChild className="gap-1.5 self-start sm:self-auto">
                            <Link href="/reports#akumulasi">
                                Lihat Rincian Lengkap <ChevronRight className="h-4 w-4" />
                            </Link>
                        </Button>
                    </div>
                </CardHeader>

                <CardContent className="space-y-5">
                    {/* Hero Accumulation + Surplus/Deficit */}
                    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 p-4 rounded-xl bg-white/80 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                        <div>
                            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                                Total Proyeksi Beban Bulan Ini (Tanpa Hitung Ganda)
                            </p>
                            <div className="flex flex-wrap items-baseline gap-3 mt-1">
                                <span className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
                                    {formatCurrency(s.projectedMonthlyTotal)}
                                </span>
                                {s.referenceIncome > 0 && (
                                    <span
                                        className={cn(
                                            'text-xs font-semibold px-2.5 py-1 rounded-full inline-flex items-center gap-1',
                                            isSurplus
                                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                                : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                                        )}
                                    >
                                        {isSurplus ? (
                                            <>
                                                <CheckCircle2 className="h-3.5 w-3.5" />
                                                Surplus {formatCurrency(s.projectedSurplus)}
                                            </>
                                        ) : (
                                            <>
                                                <AlertTriangle className="h-3.5 w-3.5" />
                                                Defisit {formatCurrency(Math.abs(s.projectedSurplus))}
                                            </>
                                        )}
                                    </span>
                                )}
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">
                                {s.referenceIncome > 0
                                    ? `Rasio beban ${s.burdenRatio.toFixed(1)}% dari ${formatCurrency(s.referenceIncome)} (${incomeSourceLabel})`
                                    : `Akumulasi bruto gabungan: ${formatCurrency(s.grossAccumulationTotal)}`}
                            </p>
                        </div>

                        <div className="text-left lg:text-right">
                            <p className="text-xs text-muted-foreground">Sisa Kewajiban Belum Terbayar</p>
                            <p className="text-lg font-bold text-amber-600 dark:text-amber-400">
                                {formatCurrency(s.remainingObligations)}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                                {isWalletSufficient ? (
                                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                        Saldo dompet cukup (+{formatCurrency(s.walletAfterObligations)})
                                    </span>
                                ) : (
                                    <span className="text-rose-600 dark:text-rose-400 font-medium">
                                        Saldo dompet kurang {formatCurrency(Math.abs(s.walletAfterObligations))}
                                    </span>
                                )}
                            </p>
                        </div>
                    </div>

                    {/* Segmented Bar */}
                    {s.projectedMonthlyTotal > 0 && (
                        <div className="space-y-2">
                            <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
                                {actualPct > 0 && (
                                    <div
                                        className="bg-rose-500 transition-all duration-500"
                                        style={{ width: `${actualPct}%` }}
                                        title={`Pengeluaran Aktual: ${formatCurrency(s.totalActualExpenses)}`}
                                    />
                                )}
                                {budgetRemPct > 0 && (
                                    <div
                                        className="bg-indigo-500 transition-all duration-500"
                                        style={{ width: `${budgetRemPct}%` }}
                                        title={`Sisa Budget & Tagihan: ${formatCurrency(s.totalBudgetRemaining)}`}
                                    />
                                )}
                                {debtRemPct > 0 && (
                                    <div
                                        className="bg-amber-500 transition-all duration-500"
                                        style={{ width: `${debtRemPct}%` }}
                                        title={`Sisa Cicilan Utang: ${formatCurrency(s.totalUnpaidMonthlyDebt)}`}
                                    />
                                )}
                            </div>
                            <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                                <span className="flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                                    Aktual Keluar ({actualPct.toFixed(0)}%)
                                </span>
                                <span className="flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block" />
                                    Sisa Budget &amp; Tagihan ({budgetRemPct.toFixed(0)}%)
                                </span>
                                <span className="flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                                    Sisa Cicilan Utang ({debtRemPct.toFixed(0)}%)
                                </span>
                            </div>
                        </div>
                    )}

                    {/* 4 Breakdown Tiles */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="p-3.5 rounded-xl border bg-white/70 dark:bg-slate-900/40 border-rose-200/70 dark:border-rose-900/40">
                            <div className="flex items-center justify-between text-xs text-rose-600 dark:text-rose-400 font-medium mb-1">
                                <span>Pengeluaran Aktual</span>
                                <TrendingDown className="h-3.5 w-3.5" />
                            </div>
                            <p className="text-lg font-bold text-rose-700 dark:text-rose-300">
                                {formatCurrency(s.totalActualExpenses)}
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                                Tercatat di transaksi bulan ini
                            </p>
                        </div>

                        <div className="p-3.5 rounded-xl border bg-white/70 dark:bg-slate-900/40 border-indigo-200/70 dark:border-indigo-900/40">
                            <div className="flex items-center justify-between text-xs text-indigo-600 dark:text-indigo-400 font-medium mb-1">
                                <span>Budget &amp; Tagihan</span>
                                <CalendarClock className="h-3.5 w-3.5" />
                            </div>
                            <p className="text-lg font-bold text-indigo-700 dark:text-indigo-300">
                                {formatCurrency(s.totalBudgetAmount)}
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                                Belum terpakai: <strong className="text-indigo-600 dark:text-indigo-400">{formatCurrency(s.totalBudgetRemaining)}</strong>
                            </p>
                        </div>

                        <div className="p-3.5 rounded-xl border bg-white/70 dark:bg-slate-900/40 border-amber-200/70 dark:border-amber-900/40">
                            <div className="flex items-center justify-between text-xs text-amber-600 dark:text-amber-400 font-medium mb-1">
                                <span>Cicilan Utang / Bln</span>
                                <CreditCard className="h-3.5 w-3.5" />
                            </div>
                            <p className="text-lg font-bold text-amber-700 dark:text-amber-300">
                                {formatCurrency(s.totalMonthlyDebtObligation)}
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                                Sisa bln ini: <strong>{formatCurrency(s.totalUnpaidMonthlyDebt)}</strong> · Total utang {formatCurrency(s.totalRemainingDebtPrincipal)}
                            </p>
                        </div>

                        <div className="p-3.5 rounded-xl border bg-white/70 dark:bg-slate-900/40 border-emerald-200/70 dark:border-emerald-900/40">
                            <div className="flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400 font-medium mb-1">
                                <span>Kecukupan Saldo Dompet</span>
                                <Wallet className="h-3.5 w-3.5" />
                            </div>
                            <p className={cn('text-lg font-bold', isWalletSufficient ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600')}>
                                {formatCurrency(s.walletAfterObligations)}
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                                Dari total saldo {formatCurrency(s.totalWalletBalance)}
                            </p>
                        </div>
                    </div>
                </CardContent>
            </Card>
        )
    }

    // ─── FULL MODE (Reports Page) ────────────────────────────────────────────
    const displayedTotal = calcMode === 'net' ? s.projectedMonthlyTotal : s.grossAccumulationTotal
    const displayedSurplus = s.referenceIncome - displayedTotal

    return (
        <section id="akumulasi" className="space-y-6">
            <Card className="border-indigo-200/60 dark:border-indigo-900/50 shadow-sm">
                <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div>
                            <CardTitle className="text-xl flex items-center gap-2">
                                <div className="p-2 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400">
                                    <Layers className="h-5 w-5" />
                                </div>
                                Akumulasi Pengeluaran, Budget &amp; Tagihan, serta Utang
                            </CardTitle>
                            <CardDescription className="mt-1">
                                Gabungan lengkap pengeluaran aktual, alokasi budget &amp; tagihan rutin, dan kewajiban cicilan utang untuk {data.monthLabel}.
                            </CardDescription>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {!month && (
                                <Input
                                    type="month"
                                    value={activeMonth}
                                    onChange={(e) => handleMonthInputChange(e.target.value)}
                                    className="w-40"
                                />
                            )}
                            <div className="inline-flex rounded-lg bg-muted p-1 text-xs">
                                <button
                                    type="button"
                                    onClick={() => setCalcMode('net')}
                                    className={cn(
                                        'px-3 py-1.5 rounded-md font-medium transition-all',
                                        calcMode === 'net'
                                            ? 'bg-background text-foreground shadow-sm'
                                            : 'text-muted-foreground hover:text-foreground'
                                    )}
                                >
                                    Proyeksi Net
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setCalcMode('gross')}
                                    className={cn(
                                        'px-3 py-1.5 rounded-md font-medium transition-all',
                                        calcMode === 'gross'
                                            ? 'bg-background text-foreground shadow-sm'
                                            : 'text-muted-foreground hover:text-foreground'
                                    )}
                                >
                                    Akumulasi Bruto
                                </button>
                            </div>
                        </div>
                    </div>
                </CardHeader>

                <CardContent className="pt-6 space-y-6">
                    {/* Explanation Banner */}
                    <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-900/40 text-xs text-indigo-900 dark:text-indigo-200">
                        <Info className="h-4 w-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
                        <div>
                            {calcMode === 'net' ? (
                                <p>
                                    <strong>Proyeksi Net (Tanpa Hitung Ganda):</strong>{' '}
                                    Pengeluaran Aktual ({formatCurrency(s.totalActualExpenses)}) + Sisa Budget &amp; Tagihan Belum Terbayar ({formatCurrency(s.totalBudgetRemaining)}) + Sisa Cicilan Utang Bulan Ini ({formatCurrency(s.totalUnpaidMonthlyDebt)}) ={' '}
                                    <strong>{formatCurrency(s.projectedMonthlyTotal)}</strong>. Transaksi yang sudah membayar tagihan atau cicilan tidak dihitung dua kali.
                                </p>
                            ) : (
                                <p>
                                    <strong>Akumulasi Bruto (Total Gabungan):</strong>{' '}
                                    Pengeluaran Aktual ({formatCurrency(s.totalActualExpenses)}) + Total Alokasi Budget &amp; Tagihan ({formatCurrency(s.totalBudgetAmount)}) + Total Cicilan Utang Bulanan ({formatCurrency(s.totalMonthlyDebtObligation)}) ={' '}
                                    <strong>{formatCurrency(s.grossAccumulationTotal)}</strong>.
                                </p>
                            )}
                        </div>
                    </div>

                    {/* 4 KPI Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                        <Card className="bg-gradient-to-br from-slate-900 to-indigo-950 text-white border-none shadow-md">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-xs font-medium text-indigo-200 uppercase tracking-wider flex items-center gap-1.5">
                                    <Calculator className="h-4 w-4" />
                                    {calcMode === 'net' ? 'Total Proyeksi Pengeluaran' : 'Total Akumulasi Bruto'}
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">{formatCurrency(displayedTotal)}</div>
                                <p className="text-xs text-indigo-200/80 mt-1">
                                    {s.referenceIncome > 0
                                        ? `${displayedSurplus >= 0 ? 'Surplus' : 'Defisit'} ${formatCurrency(Math.abs(displayedSurplus))} vs acuan pemasukan`
                                        : 'Atur gajian dompet untuk rasio beban'}
                                </p>
                            </CardContent>
                        </Card>

                        <Card className="border-rose-200/60 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/10">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-xs font-medium text-rose-600 dark:text-rose-400 uppercase tracking-wider flex items-center gap-1.5">
                                    <TrendingDown className="h-4 w-4" />
                                    Pengeluaran Aktual
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-rose-700 dark:text-rose-300">
                                    {formatCurrency(s.totalActualExpenses)}
                                </div>
                                <p className="text-xs text-muted-foreground mt-1">
                                    Umum: {formatCurrency(s.otherActualExpenses)} · Budget: {formatCurrency(s.budgetSpentThisMonth)} · Utang: {formatCurrency(s.debtPaidThisMonth)}
                                </p>
                            </CardContent>
                        </Card>

                        <Card className="border-indigo-200/60 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/10">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-xs font-medium text-indigo-600 dark:text-indigo-400 uppercase tracking-wider flex items-center gap-1.5">
                                    <Receipt className="h-4 w-4" />
                                    Budget &amp; Tagihan
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-indigo-700 dark:text-indigo-300">
                                    {formatCurrency(s.totalBudgetAmount)}
                                </div>
                                <p className="text-xs text-muted-foreground mt-1">
                                    Terbayar {formatCurrency(s.totalBudgetSpent)} · Sisa{' '}
                                    <strong className="text-indigo-600 dark:text-indigo-400">{formatCurrency(s.totalBudgetRemaining)}</strong>
                                </p>
                            </CardContent>
                        </Card>

                        <Card className="border-amber-200/60 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/10">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-xs font-medium text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                                    <CreditCard className="h-4 w-4" />
                                    Cicilan &amp; Sisa Utang
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-amber-700 dark:text-amber-300">
                                    {formatCurrency(s.totalMonthlyDebtObligation)}
                                    <span className="text-xs font-normal text-muted-foreground"> /bln</span>
                                </div>
                                <p className="text-xs text-muted-foreground mt-1">
                                    Sisa bln ini {formatCurrency(s.totalUnpaidMonthlyDebt)} · Pokok utang {formatCurrency(s.totalRemainingDebtPrincipal)}
                                </p>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Income & Wallet Coverage Strip */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl border bg-muted/20">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400">
                                <Banknote className="h-5 w-5" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground">Jadwal Gajian Dompet</p>
                                <p className="font-bold text-base text-emerald-700 dark:text-emerald-300">
                                    {formatCurrency(s.scheduledSalaryIncome)}
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                    {s.salaryWalletsCount > 0
                                        ? `${s.salaryWalletsCount} dompet dengan gajian aktif`
                                        : 'Belum diatur di halaman Dompet'}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-3">
                            <div className="p-2.5 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400">
                                <Wallet className="h-5 w-5" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground">Total Saldo Dompet Saat Ini</p>
                                <p className="font-bold text-base text-blue-700 dark:text-blue-300">
                                    {formatCurrency(s.totalWalletBalance)}
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                    Sisa kewajiban bulan ini: {formatCurrency(s.remainingObligations)}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-3">
                            <div
                                className={cn(
                                    'p-2.5 rounded-lg',
                                    isWalletSufficient
                                        ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600'
                                        : 'bg-rose-100 dark:bg-rose-900/40 text-rose-600'
                                )}
                            >
                                {isWalletSufficient ? (
                                    <CheckCircle2 className="h-5 w-5" />
                                ) : (
                                    <AlertTriangle className="h-5 w-5" />
                                )}
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground">Proyeksi Saldo Setelah Kewajiban</p>
                                <p
                                    className={cn(
                                        'font-bold text-base',
                                        isWalletSufficient ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600'
                                    )}
                                >
                                    {formatCurrency(s.walletAfterObligations)}
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                    {isWalletSufficient
                                        ? 'Dana dompet mencukupi seluruh sisa kewajiban'
                                        : 'Perlu tambahan dana untuk menutup sisa kewajiban'}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* 6-Month Accumulation Trend Chart */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="font-semibold text-base">Tren Akumulasi 6 Bulan Terakhir</h3>
                                <p className="text-xs text-muted-foreground">
                                    Perbandingan Pemasukan vs Pengeluaran Aktual + Sisa Budget/Tagihan + Kewajiban Cicilan Utang
                                </p>
                            </div>
                        </div>
                        <div className="h-[300px] w-full pt-2">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={data.trend6Months} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#888" opacity={0.2} />
                                    <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
                                    <YAxis
                                        axisLine={false}
                                        tickLine={false}
                                        tickFormatter={(v) => `Rp${Math.round(v / 1000).toLocaleString('id-ID')}k`}
                                        tick={{ fontSize: 11 }}
                                    />
                                    <Tooltip content={<TrendTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
                                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }} />
                                    <Bar dataKey="income" name="Pemasukan" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={32} />
                                    <Bar dataKey="actualExpenses" name="Pengeluaran Aktual" stackId="outflow" fill="#f43f5e" maxBarSize={32} />
                                    <Bar dataKey="budgetRemaining" name="Sisa Budget & Tagihan" stackId="outflow" fill="#6366f1" maxBarSize={32} />
                                    <Bar dataKey="unpaidDebt" name="Sisa Cicilan Utang" stackId="outflow" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={32} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    {/* 3-Tab Itemized Breakdown */}
                    <div className="space-y-4">
                        <div className="flex flex-wrap gap-1 bg-muted/50 p-1 rounded-lg w-fit">
                            <button
                                type="button"
                                onClick={() => setActiveTab('budgets')}
                                className={cn(
                                    'px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-all',
                                    activeTab === 'budgets'
                                        ? 'bg-background text-foreground shadow-sm'
                                        : 'text-muted-foreground hover:text-foreground'
                                )}
                            >
                                Budget &amp; Tagihan ({data.budgets.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('debts')}
                                className={cn(
                                    'px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-all',
                                    activeTab === 'debts'
                                        ? 'bg-background text-foreground shadow-sm'
                                        : 'text-muted-foreground hover:text-foreground'
                                )}
                            >
                                Utang &amp; Cicilan ({data.debts.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('expenses')}
                                className={cn(
                                    'px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-all',
                                    activeTab === 'expenses'
                                        ? 'bg-background text-foreground shadow-sm'
                                        : 'text-muted-foreground hover:text-foreground'
                                )}
                            >
                                Rincian Pengeluaran ({data.expensesByCategory.length})
                            </button>
                        </div>

                        {activeTab === 'budgets' && (
                            <div className="space-y-3">
                                {data.budgets.length === 0 ? (
                                    <div className="text-center py-8 border border-dashed rounded-xl text-sm text-muted-foreground">
                                        Belum ada budget atau tagihan untuk bulan {data.monthLabel}.{' '}
                                        <Link href="/budget" className="text-indigo-600 font-medium hover:underline">
                                            Buat di halaman Budget
                                        </Link>
                                    </div>
                                ) : (
                                    <div className="grid gap-3 md:grid-cols-2">
                                        {data.budgets.map((b) => {
                                            const pct = b.amount > 0 ? Math.min(100, Math.round((b.spent / b.amount) * 100)) : 0
                                            return (
                                                <div key={b.id} className="p-4 rounded-xl border bg-card space-y-2.5">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <span
                                                                className="w-3 h-3 rounded-full shrink-0"
                                                                style={{ backgroundColor: b.categoryColor }}
                                                            />
                                                            <span className="font-semibold text-sm truncate">{b.categoryName}</span>
                                                            {b.isProjectedRecurring ? (
                                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-medium">
                                                                    Proyeksi Rutin
                                                                </span>
                                                            ) : b.isRecurring ? (
                                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                                                                    Rutin
                                                                </span>
                                                            ) : null}
                                                        </div>
                                                        <span
                                                            className={cn(
                                                                'text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0',
                                                                b.isPaid
                                                                    ? 'bg-emerald-100 text-emerald-700'
                                                                    : 'bg-amber-100 text-amber-700'
                                                            )}
                                                        >
                                                            {b.isPaid ? 'Lunas / Terpenuhi' : 'Belum Lunas'}
                                                        </span>
                                                    </div>

                                                    <Progress value={pct} className="h-2" />

                                                    <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                                                        <span>
                                                            Terpakai: <strong className="text-foreground">{formatCurrency(b.spent)}</strong> / {formatCurrency(b.amount)}
                                                        </span>
                                                        <span>
                                                            Sisa:{' '}
                                                            <strong className={b.remaining > 0 ? 'text-indigo-600' : 'text-emerald-600'}>
                                                                {formatCurrency(b.remaining)}
                                                            </strong>
                                                        </span>
                                                    </div>

                                                    {b.dueDate && (
                                                        <p className="text-[11px] text-muted-foreground">
                                                            Jatuh tempo: {new Date(b.dueDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                                                        </p>
                                                    )}
                                                </div>
                                            )
                                        })}
                                    </div>
                                )}
                                <div className="flex justify-end">
                                    <Button variant="ghost" size="sm" asChild className="text-indigo-600 gap-1">
                                        <Link href="/budget">
                                            Kelola Tagihan &amp; Budget <ArrowUpRight className="h-3.5 w-3.5" />
                                        </Link>
                                    </Button>
                                </div>
                            </div>
                        )}

                        {activeTab === 'debts' && (
                            <div className="space-y-3">
                                {data.debts.length === 0 ? (
                                    <div className="text-center py-8 border border-dashed rounded-xl text-sm text-muted-foreground">
                                        Tidak ada kewajiban utang aktif saat ini.{' '}
                                        <Link href="/debts" className="text-indigo-600 font-medium hover:underline">
                                            Lihat halaman Utang &amp; Cicilan
                                        </Link>
                                    </div>
                                ) : (
                                    <div className="grid gap-3 md:grid-cols-2">
                                        {data.debts.map((d) => {
                                            const monthPct =
                                                d.effectiveMonthlyPayment > 0
                                                    ? Math.min(100, Math.round((d.paidThisMonth / d.effectiveMonthlyPayment) * 100))
                                                    : 0
                                            return (
                                                <div key={d.id} className="p-4 rounded-xl border bg-card space-y-2.5">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div>
                                                            <p className="font-semibold text-sm">{d.name}</p>
                                                            <p className="text-[11px] text-muted-foreground capitalize">
                                                                {d.type.replace(/_/g, ' ')}
                                                            </p>
                                                        </div>
                                                        <span
                                                            className={cn(
                                                                'text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0',
                                                                d.isPaidThisMonth
                                                                    ? 'bg-emerald-100 text-emerald-700'
                                                                    : 'bg-rose-100 text-rose-700'
                                                            )}
                                                        >
                                                            {d.isPaidThisMonth ? 'Cicilan Bln Ini Lunas' : 'Perlu Dibayar'}
                                                        </span>
                                                    </div>

                                                    <Progress value={monthPct} className="h-2" />

                                                    <div className="grid grid-cols-2 gap-2 text-xs">
                                                        <div>
                                                            <p className="text-muted-foreground">Cicilan Bulan Ini</p>
                                                            <p className="font-bold text-amber-600">
                                                                {formatCurrency(d.effectiveMonthlyPayment)}
                                                            </p>
                                                        </div>
                                                        <div>
                                                            <p className="text-muted-foreground">Sisa Bulan Ini</p>
                                                            <p className="font-bold text-rose-600">
                                                                {formatCurrency(d.remainingThisMonth)}
                                                            </p>
                                                        </div>
                                                        <div>
                                                            <p className="text-muted-foreground">Sudah Dibayar Bln Ini</p>
                                                            <p className="font-medium text-emerald-600">
                                                                {formatCurrency(d.paidThisMonth)}
                                                            </p>
                                                        </div>
                                                        <div>
                                                            <p className="text-muted-foreground">Total Sisa Pokok</p>
                                                            <p className="font-semibold">
                                                                {formatCurrency(d.remainingAmount)}
                                                            </p>
                                                        </div>
                                                    </div>

                                                    {d.dueDate && (
                                                        <p className="text-[11px] text-muted-foreground">
                                                            Jatuh tempo: {new Date(d.dueDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                                                        </p>
                                                    )}
                                                </div>
                                            )
                                        })}
                                    </div>
                                )}
                                <div className="flex justify-end">
                                    <Button variant="ghost" size="sm" asChild className="text-rose-600 gap-1">
                                        <Link href="/debts">
                                            Kelola Utang &amp; Cicilan <ArrowUpRight className="h-3.5 w-3.5" />
                                        </Link>
                                    </Button>
                                </div>
                            </div>
                        )}

                        {activeTab === 'expenses' && (
                            <div className="space-y-4">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="p-3.5 rounded-xl border bg-muted/20">
                                        <p className="text-xs text-muted-foreground">Pengeluaran Umum</p>
                                        <p className="text-base font-bold mt-0.5">{formatCurrency(s.otherActualExpenses)}</p>
                                    </div>
                                    <div className="p-3.5 rounded-xl border bg-muted/20">
                                        <p className="text-xs text-muted-foreground">Pengeluaran Terkait Budget</p>
                                        <p className="text-base font-bold text-indigo-600 mt-0.5">
                                            {formatCurrency(s.budgetSpentThisMonth)}
                                        </p>
                                    </div>
                                    <div className="p-3.5 rounded-xl border bg-muted/20">
                                        <p className="text-xs text-muted-foreground">Pembayaran Cicilan Utang</p>
                                        <p className="text-base font-bold text-amber-600 mt-0.5">
                                            {formatCurrency(s.debtPaidThisMonth)}
                                        </p>
                                    </div>
                                </div>

                                {data.expensesByCategory.length === 0 ? (
                                    <div className="text-center py-8 border border-dashed rounded-xl text-sm text-muted-foreground">
                                        Belum ada transaksi pengeluaran pada {data.monthLabel}.
                                    </div>
                                ) : (
                                    <div className="divide-y rounded-xl border">
                                        {data.expensesByCategory.map((cat) => (
                                            <div
                                                key={cat.categoryId || cat.name}
                                                className="flex items-center justify-between p-3.5 text-sm"
                                            >
                                                <div className="flex items-center gap-2.5">
                                                    <span
                                                        className="w-3 h-3 rounded-full shrink-0"
                                                        style={{ backgroundColor: cat.color }}
                                                    />
                                                    <div>
                                                        <p className="font-medium">{cat.name}</p>
                                                        <p className="text-[11px] text-muted-foreground">{cat.count} transaksi</p>
                                                    </div>
                                                </div>
                                                <span className="font-bold text-rose-600">
                                                    {formatCurrency(cat.amount)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </CardContent>
            </Card>
        </section>
    )
}
