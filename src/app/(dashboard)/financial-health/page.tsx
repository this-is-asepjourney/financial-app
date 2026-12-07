'use client'

import { useState, useEffect, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { FinancialScoreGauge } from '@/components/charts/FinancialScoreGauge'
import {
    calculateFinHealthScore,
    FinancialData,
    FinancialDiagnosis,
    FinancialHealthResult,
} from '@/lib/financial-calculation'
import { formatCurrency } from '@/lib/utils'
import { cn } from '@/lib/utils'
import {
    Activity,
    Info,
    ArrowLeft,
    TrendingUp,
    PiggyBank,
    CreditCard,
    Target,
    BookOpen,
    RefreshCw,
    Calculator,
    AlertTriangle,
    CheckCircle,
    Bot,
    Sparkles,
    Wallet,
    ShieldCheck,
    ArrowUpRight,
    CheckCircle2,
    AlertOctagon,
    Lightbulb,
} from 'lucide-react'

interface SyncSummary {
    walletsCount: number
    budgetsCount: number
    activeDebtsCount: number
    paylaterCount: number
    investmentsCount: number
    activeGoalsCount: number
    lastSyncedAt: string
}

export default function FinancialHealthPage() {
    const { data: session } = useSession()
    const user = session?.user
    const [loading, setLoading] = useState(true)
    const [isRefreshing, setIsRefreshing] = useState(false)
    const [realData, setRealData] = useState<FinancialData | null>(null)
    const [realHealth, setRealHealth] = useState<FinancialHealthResult | null>(null)
    const [diagnosis, setDiagnosis] = useState<FinancialDiagnosis | null>(null)
    const [syncSummary, setSyncSummary] = useState<SyncSummary | null>(null)

    // Simulation state
    const [simData, setSimData] = useState<FinancialData | null>(null)
    const [simHealth, setSimHealth] = useState<FinancialHealthResult | null>(null)

    const fetchHealthData = useCallback(async () => {
        if (!user?.id) {
            setLoading(false)
            return
        }
        try {
            const res = await fetch('/api/financial-health', { cache: 'no-store' })
            if (res.ok) {
                const data = await res.json()
                setRealData(data.financialData)
                setRealHealth(data.health)
                setDiagnosis(data.diagnosis || null)
                setSyncSummary(data.syncSummary || null)
                setSimData(JSON.parse(JSON.stringify(data.financialData)))
                setSimHealth(data.health)
            }
        } catch (error) {
            console.error('Error fetching health data:', error)
        } finally {
            setLoading(false)
            setIsRefreshing(false)
        }
    }, [user])

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchHealthData()
        }, 0)
        return () => clearTimeout(timer)
    }, [fetchHealthData])

    const handleRefresh = () => {
        setIsRefreshing(true)
        fetchHealthData()
    }

    const handleSimChange = (field: keyof FinancialData, value: number) => {
        if (!simData) return
        const newData = { ...simData, [field]: value }

        if (newData.monthlyExpenses > newData.monthlyIncome) {
            newData.monthlyExpenses = newData.monthlyIncome
        }
        if (newData.monthlyDebtPayments > newData.monthlyExpenses) {
            newData.monthlyDebtPayments = newData.monthlyExpenses
        }

        newData.monthlySavings = newData.monthlyIncome - newData.monthlyExpenses
        if (field === 'monthlyExpenses') {
            newData.projectedMonthlyOutflow = value
        }

        setSimData(newData)
        setSimHealth(calculateFinHealthScore(newData))
    }

    const resetSimulation = () => {
        if (realData && realHealth) {
            setSimData(JSON.parse(JSON.stringify(realData)))
            setSimHealth(realHealth)
        }
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
            </div>
        )
    }

    if (!realData || !realHealth || !simData || !simHealth) return null

    const isSimulated =
        simData.monthlyIncome !== realData.monthlyIncome ||
        simData.monthlyExpenses !== realData.monthlyExpenses ||
        simData.monthlyDebtPayments !== realData.monthlyDebtPayments ||
        simData.emergencyFund !== realData.emergencyFund

    return (
        <div className="p-4 sm:p-6 space-y-6 max-w-[1320px] mx-auto pb-20">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <Button variant="ghost" size="icon" asChild>
                        <Link href="/dashboard"><ArrowLeft className="h-5 w-5" /></Link>
                    </Button>
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-indigo-700 to-indigo-500 dark:from-indigo-400 dark:to-indigo-300">
                            Pusat Kesehatan Finansial
                        </h1>
                        <p className="text-muted-foreground mt-1 text-sm">
                            Tersinkronisasi otomatis dengan Dompet, Transaksi, Budget/Tagihan, Utang &amp; PayLater, Goals, serta Investasi.
                        </p>
                    </div>
                </div>
                <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isRefreshing} className="gap-2 self-start sm:self-auto">
                    <RefreshCw className={cn('h-4 w-4', isRefreshing && 'animate-spin')} />
                    Sinkronkan Ulang
                </Button>
            </div>

            {/* Overall Category & Sync Strip */}
            <Card className="border-indigo-200/70 dark:border-indigo-900/50 bg-gradient-to-r from-indigo-50/70 via-background to-emerald-50/40 dark:from-indigo-950/20 dark:via-background dark:to-emerald-950/10">
                <CardContent className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                Kategori Kesehatan Finansial Anda:
                            </span>
                            <span
                                className={cn(
                                    'text-xs font-bold px-2.5 py-1 rounded-full',
                                    realHealth.status === 'excellent'
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : realHealth.status === 'good'
                                            ? 'bg-blue-100 text-blue-700'
                                            : realHealth.status === 'fair'
                                                ? 'bg-amber-100 text-amber-700'
                                                : 'bg-rose-100 text-rose-700'
                                )}
                            >
                                {realHealth.categoryLabel} ({realHealth.overallScore}/100)
                            </span>
                        </div>
                        <p className="text-sm text-slate-700 dark:text-slate-300">
                            {diagnosis?.overallSummary || realHealth.categoryDescription}
                        </p>
                    </div>
                    {syncSummary && (
                        <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground shrink-0">
                            <span className="px-2 py-1 rounded-md bg-background border">{syncSummary.walletsCount} Dompet</span>
                            <span className="px-2 py-1 rounded-md bg-background border">{syncSummary.budgetsCount} Budget</span>
                            <span className="px-2 py-1 rounded-md bg-background border">{syncSummary.activeDebtsCount} Utang ({syncSummary.paylaterCount} PayLater)</span>
                            <span className="px-2 py-1 rounded-md bg-background border">{syncSummary.investmentsCount} Investasi</span>
                            <span className="px-2 py-1 rounded-md bg-background border">{syncSummary.activeGoalsCount} Goals</span>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* 6 Synchronized Summary Cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                <Card className="border-blue-200/60 dark:border-blue-900/40">
                    <CardContent className="p-4">
                        <p className="text-xs text-muted-foreground flex items-center gap-1"><Wallet className="h-3.5 w-3.5 text-blue-600" /> Total Dompet</p>
                        <p className="text-lg font-bold text-blue-600 mt-1">{formatCurrency(realData.totalWalletBalance ?? 0)}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">Darurat: {formatCurrency(realData.emergencyFund)}</p>
                    </CardContent>
                </Card>
                <Card className="border-emerald-200/60 dark:border-emerald-900/40">
                    <CardContent className="p-4">
                        <p className="text-xs text-muted-foreground">Acuan Pemasukan</p>
                        <p className="text-lg font-bold text-emerald-600 mt-1">{formatCurrency(realData.monthlyIncome)}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                            Gajian Dompet: {formatCurrency(realData.scheduledSalaryIncome ?? 0)}
                        </p>
                    </CardContent>
                </Card>
                <Card className="border-rose-200/60 dark:border-rose-900/40">
                    <CardContent className="p-4">
                        <p className="text-xs text-muted-foreground">Akumulasi Beban</p>
                        <p className="text-lg font-bold text-rose-600 mt-1">
                            {formatCurrency(realData.projectedMonthlyOutflow ?? realData.monthlyExpenses)}
                        </p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                            Aktual: {formatCurrency(realData.monthlyExpenses)}
                        </p>
                    </CardContent>
                </Card>
                <Card className="border-amber-200/60 dark:border-amber-900/40">
                    <CardContent className="p-4">
                        <p className="text-xs text-muted-foreground">Utang &amp; PayLater</p>
                        <p className="text-lg font-bold text-amber-600 mt-1">{formatCurrency(realData.totalDebt)}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                            PayLater: {formatCurrency(realData.paylaterRemaining ?? 0)}
                        </p>
                    </CardContent>
                </Card>
                <Card className="border-teal-200/60 dark:border-teal-900/40">
                    <CardContent className="p-4">
                        <p className="text-xs text-muted-foreground">Investasi &amp; Goals</p>
                        <p className="text-lg font-bold text-teal-600 mt-1">{formatCurrency(realData.investments)}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                            Goals: {formatCurrency(realData.goalsTotalCurrent ?? 0)}
                        </p>
                    </CardContent>
                </Card>
                <Card className="border-indigo-200/60 dark:border-indigo-900/40">
                    <CardContent className="p-4">
                        <p className="text-xs text-muted-foreground">Kekayaan Bersih</p>
                        <p className={cn('text-lg font-bold mt-1', (realData.netWorth ?? 0) >= 0 ? 'text-indigo-600' : 'text-rose-600')}>
                            {formatCurrency(realData.netWorth ?? 0)}
                        </p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">Aset + Piutang − Utang</p>
                    </CardContent>
                </Card>
            </div>

            {/* 6-Pillar Categorization Grid */}
            <Card className="shadow-sm">
                <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/60">
                    <CardTitle className="text-lg flex items-center gap-2">
                        <ShieldCheck className="h-5 w-5 text-indigo-600" />
                        Kategorisasi Kesehatan Finansial (6 Pilar Tersinkronisasi)
                    </CardTitle>
                    <CardDescription>
                        Setiap pilar mengakumulasi kondisi dompet, tagihan, PayLater, utang, dan aset Anda secara real-time.
                    </CardDescription>
                </CardHeader>
                <CardContent className="pt-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {realHealth.pillars.map((pillar) => {
                            const badgeCls =
                                pillar.category === 'Sangat Sehat'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : pillar.category === 'Sehat'
                                        ? 'bg-blue-100 text-blue-700'
                                        : pillar.category === 'Waspada'
                                            ? 'bg-amber-100 text-amber-700'
                                            : 'bg-rose-100 text-rose-700'
                            return (
                                <div key={pillar.key} className="p-4 rounded-xl border bg-card flex flex-col justify-between gap-3">
                                    <div className="space-y-2">
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <p className="font-semibold text-sm">{pillar.label}</p>
                                                <p className="text-[11px] text-muted-foreground">Bobot {pillar.weight}% · {pillar.targetLabel}</p>
                                            </div>
                                            <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0', badgeCls)}>
                                                {pillar.category}
                                            </span>
                                        </div>
                                        <div className="flex items-baseline justify-between">
                                            <span className="text-xl font-bold">{pillar.displayValue}</span>
                                            <span className="text-xs font-semibold text-muted-foreground">Skor {pillar.score}/100</span>
                                        </div>
                                        <Progress value={pillar.score} className="h-2" />
                                        <p className="text-xs text-muted-foreground leading-relaxed">{pillar.summary}</p>
                                    </div>
                                    <Link href={pillar.href} className="text-xs font-medium text-indigo-600 hover:underline inline-flex items-center gap-1 w-fit">
                                        Kelola Pilar Ini <ArrowUpRight className="h-3.5 w-3.5" />
                                    </Link>
                                </div>
                            )
                        })}
                    </div>
                </CardContent>
            </Card>

            {/* Diagnosis & Prioritized Actionable Solutions */}
            {diagnosis && (
                <div className="grid lg:grid-cols-3 gap-6">
                    <Card className="lg:col-span-2 border-rose-200/70 dark:border-rose-900/50 shadow-sm">
                        <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/60">
                            <CardTitle className="text-lg flex items-center gap-2">
                                <Lightbulb className="h-5 w-5 text-amber-500" />
                                Diagnosis Masalah &amp; Solusi Konkret
                            </CardTitle>
                            <CardDescription>
                                Rekomendasi prioritas berdasarkan kondisi keuangan nyata dari seluruh fitur yang tersinkronisasi.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="pt-4 space-y-4">
                            {diagnosis.issues.length === 0 ? (
                                <div className="p-6 text-center rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 text-emerald-800 dark:text-emerald-300">
                                    <CheckCircle2 className="h-10 w-10 mx-auto mb-2 text-emerald-600" />
                                    <p className="font-semibold">Tidak Ada Masalah Finansial Terdeteksi!</p>
                                    <p className="text-xs mt-1">Semua pilar keuangan Anda berada pada kondisi sehat.</p>
                                </div>
                            ) : (
                                diagnosis.issues.map((issue) => (
                                    <div
                                        key={issue.id}
                                        className={cn(
                                            'p-4 rounded-xl border-l-4 space-y-2.5 bg-card border',
                                            issue.severity === 'critical'
                                                ? 'border-l-rose-500 bg-rose-50/40 dark:bg-rose-950/15'
                                                : issue.severity === 'warning'
                                                    ? 'border-l-amber-500 bg-amber-50/40 dark:bg-amber-950/15'
                                                    : 'border-l-blue-500 bg-blue-50/30 dark:bg-blue-950/15'
                                        )}
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                {issue.severity === 'critical' ? (
                                                    <AlertOctagon className="h-4 w-4 text-rose-600 shrink-0" />
                                                ) : issue.severity === 'warning' ? (
                                                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                                                ) : (
                                                    <Info className="h-4 w-4 text-blue-600 shrink-0" />
                                                )}
                                                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                                    {issue.category}
                                                </span>
                                            </div>
                                            <span
                                                className={cn(
                                                    'text-[10px] font-bold px-2 py-0.5 rounded-full uppercase',
                                                    issue.severity === 'critical'
                                                        ? 'bg-rose-100 text-rose-700'
                                                        : issue.severity === 'warning'
                                                            ? 'bg-amber-100 text-amber-700'
                                                            : 'bg-blue-100 text-blue-700'
                                                )}
                                            >
                                                {issue.severity === 'critical' ? 'Prioritas Kritis' : issue.severity === 'warning' ? 'Perlu Perhatian' : 'Optimasi'}
                                            </span>
                                        </div>

                                        <h4 className="font-semibold text-sm sm:text-base">{issue.title}</h4>
                                        <p className="text-xs text-muted-foreground">{issue.impact}</p>

                                        <div className="p-3 rounded-lg bg-background/80 border text-xs space-y-1">
                                            <p className="font-semibold text-indigo-700 dark:text-indigo-300">Langkah Solusi:</p>
                                            <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                                                {issue.solutions.map((sol, idx) => (
                                                    <li key={idx}>{sol}</li>
                                                ))}
                                            </ul>
                                        </div>

                                        <div>
                                            <Button variant="outline" size="sm" asChild className="h-8 text-xs gap-1">
                                                <Link href={issue.actionHref}>
                                                    {issue.actionLabel} <ArrowUpRight className="h-3.5 w-3.5" />
                                                </Link>
                                            </Button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </CardContent>
                    </Card>

                    <Card className="border-emerald-200/70 dark:border-emerald-900/50 shadow-sm h-fit">
                        <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/60">
                            <CardTitle className="text-lg flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-5 w-5" />
                                Kekuatan Finansial Anda
                            </CardTitle>
                            <CardDescription>Hal-hal positif yang sudah berjalan baik</CardDescription>
                        </CardHeader>
                        <CardContent className="pt-4">
                            {diagnosis.strengths.length === 0 ? (
                                <p className="text-xs text-muted-foreground">
                                    Terus lengkapi catatan dompet, budget, dan tabungan untuk membangun kekuatan finansial Anda.
                                </p>
                            ) : (
                                <ul className="space-y-3">
                                    {diagnosis.strengths.map((st, idx) => (
                                        <li key={idx} className="flex items-start gap-2.5 text-sm">
                                            <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                                            <span className="text-slate-700 dark:text-slate-300">{st}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </CardContent>
                    </Card>
                </div>
            )}

            {/* Existing Simulator & Methodology */}
            <div className="grid lg:grid-cols-3 gap-6">
                {/* Left Column: Current Score & Simulator Inputs */}
                <div className="lg:col-span-1 space-y-6">
                    <div className="relative">
                        {isSimulated && (
                            <div className="absolute -top-3 -right-3 bg-amber-500 text-white text-xs font-bold px-3 py-1 rounded-full z-10 animate-bounce shadow-lg flex items-center gap-1">
                                <Calculator className="h-3 w-3" /> Simulasi
                            </div>
                        )}
                        <FinancialScoreGauge
                            score={simHealth.overallScore}
                            status={simHealth.status}
                            breakdown={{
                                savingsRate: simHealth.savingsRate.score,
                                emergencyFund: simHealth.emergencyFund.score,
                                dti: simHealth.dti.score,
                                budgetAdherence: simHealth.budgetAdherence.score,
                                liquidityCoverage: simHealth.liquidityCoverage.score,
                                investmentRatio: simHealth.investmentRatio.score,
                            }}
                        />
                    </div>

                    <Card className="border-indigo-100 dark:border-indigo-900/50 shadow-sm relative overflow-hidden">
                        <div className="absolute top-0 right-0 p-4 opacity-5 pointer-events-none">
                            <Activity className="h-32 w-32" />
                        </div>
                        <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/60">
                            <CardTitle className="text-lg flex items-center gap-2 text-indigo-700 dark:text-indigo-400">
                                <TrendingUp className="h-5 w-5" />
                                What-If Simulator
                            </CardTitle>
                            <CardDescription>Ubah angka di bawah untuk melihat dampaknya pada skor Anda secara instan.</CardDescription>
                        </CardHeader>
                        <CardContent className="pt-6 space-y-6 relative z-10">
                            <div className="space-y-3">
                                <div className="flex justify-between items-center text-sm font-medium">
                                    <label>Pemasukan Bulanan</label>
                                    <span className="text-emerald-600">{formatCurrency(simData.monthlyIncome)}</span>
                                </div>
                                <input
                                    type="range"
                                    min={0}
                                    max={Math.max((realData?.monthlyIncome || 10000000) * 3, 50000000)}
                                    step={100000}
                                    value={simData.monthlyIncome}
                                    onChange={(e) => handleSimChange('monthlyIncome', Number(e.target.value))}
                                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                                />
                            </div>

                            <div className="space-y-3">
                                <div className="flex justify-between items-center text-sm font-medium">
                                    <label>Pengeluaran Bulanan</label>
                                    <span className="text-rose-600">{formatCurrency(simData.monthlyExpenses)}</span>
                                </div>
                                <input
                                    type="range"
                                    min={0}
                                    max={Math.max(simData.monthlyIncome, 1000000)}
                                    step={100000}
                                    value={simData.monthlyExpenses}
                                    onChange={(e) => handleSimChange('monthlyExpenses', Number(e.target.value))}
                                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-rose-500"
                                />
                            </div>

                            <div className="space-y-3">
                                <div className="flex justify-between items-center text-sm font-medium">
                                    <label>Total Cicilan Utang/PayLater</label>
                                    <span className="text-amber-600">{formatCurrency(simData.monthlyDebtPayments)}</span>
                                </div>
                                <input
                                    type="range"
                                    min={0}
                                    max={Math.max(simData.monthlyIncome, 1000000)}
                                    step={100000}
                                    value={simData.monthlyDebtPayments}
                                    onChange={(e) => handleSimChange('monthlyDebtPayments', Number(e.target.value))}
                                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-amber-500"
                                />
                            </div>

                            <div className="space-y-3">
                                <div className="flex justify-between items-center text-sm font-medium">
                                    <label>Tabungan Dana Darurat</label>
                                    <span className="text-blue-600">{formatCurrency(simData.emergencyFund)}</span>
                                </div>
                                <input
                                    type="range"
                                    min={0}
                                    max={Math.max((realData?.totalAssets || 0) * 2, (simData.monthlyExpenses || 5000000) * 12, 50000000)}
                                    step={100000}
                                    value={simData.emergencyFund}
                                    onChange={(e) => handleSimChange('emergencyFund', Number(e.target.value))}
                                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-500"
                                />
                            </div>

                            {isSimulated && (
                                <div className="pt-2">
                                    <Button onClick={resetSimulation} variant="outline" className="w-full text-xs">
                                        <RefreshCw className="h-3 w-3 mr-2" /> Kembalikan ke Data Asli
                                    </Button>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>

                {/* Right Column: Burn Rate & Methodology */}
                <div className="lg:col-span-2 space-y-6">
                    {(() => {
                        const payday = realData.paydayDate || 1
                        const now = new Date()
                        const currentDay = now.getDate()
                        const currentMonth = now.getMonth()
                        const currentYear = now.getFullYear()

                        let lastPaydayDate = new Date(currentYear, currentMonth, payday)
                        let nextPaydayDate = new Date(currentYear, currentMonth + 1, payday)

                        if (currentDay < payday) {
                            lastPaydayDate = new Date(currentYear, currentMonth - 1, payday)
                            nextPaydayDate = new Date(currentYear, currentMonth, payday)
                        }

                        const totalDays = Math.max(1, (nextPaydayDate.getTime() - lastPaydayDate.getTime()) / (1000 * 60 * 60 * 24))
                        const daysPassed = Math.max(0, (now.getTime() - lastPaydayDate.getTime()) / (1000 * 60 * 60 * 24))
                        const daysLeft = Math.max(0, (nextPaydayDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))

                        const timeSpentPct = daysPassed / totalDays
                        const moneySpentPct = realData.monthlyIncome > 0 ? realData.monthlyExpenses / realData.monthlyIncome : 0

                        const isBoros = moneySpentPct > timeSpentPct + 0.15
                        const isSafe = moneySpentPct <= timeSpentPct + 0.05

                        const topWantsName = realData.topWantsCategory?.name || 'Keinginan'
                        const topNeedsName = realData.topNeedsCategory?.name || 'Kebutuhan'

                        return (
                            <Card className={`border-l-4 ${isBoros ? 'border-l-rose-500 bg-rose-50 dark:bg-rose-950/20' : isSafe ? 'border-l-emerald-500 bg-emerald-50 dark:bg-emerald-950/20' : 'border-l-amber-500 bg-amber-50 dark:bg-amber-950/20'}`}>
                                <CardContent className="p-5 flex items-start gap-4">
                                    {isBoros ? <AlertTriangle className="h-6 w-6 text-rose-500 mt-1 shrink-0" /> : isSafe ? <CheckCircle className="h-6 w-6 text-emerald-500 mt-1 shrink-0" /> : <Info className="h-6 w-6 text-amber-500 mt-1 shrink-0" />}
                                    <div className="space-y-2">
                                        <h4 className={`font-semibold ${isBoros ? 'text-rose-700 dark:text-rose-400' : isSafe ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                                            {isBoros ? 'Peringatan: Pengeluaran Anda Terlalu Cepat (Boros)!' : isSafe ? 'Bagus! Kecepatan Pengeluaran Anda Terkendali.' : 'Perhatikan Kecepatan Pengeluaran Anda.'}
                                        </h4>
                                        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                                            Gajian berikutnya dalam <strong>{Math.ceil(daysLeft)} hari</strong> (Tgl {payday}).<br />
                                            Waktu sejak gajian lalu: <strong>{(timeSpentPct * 100).toFixed(0)}%</strong> berlalu,
                                            tetapi Anda sudah menghabiskan <strong>{(moneySpentPct * 100).toFixed(0)}%</strong> dari acuan pemasukan.
                                        </p>
                                        {isBoros && (
                                            <p className="text-sm text-rose-600 font-medium">
                                                Saldo Anda berisiko habis sebelum waktu gajian tiba. Kurangi pengeluaran &apos;Wants&apos; (keinginan) Anda sekarang!
                                            </p>
                                        )}
                                    </div>
                                </CardContent>

                                <div className="border-t border-slate-200/50 dark:border-slate-800/50 bg-white/50 dark:bg-slate-900/50 p-4 sm:p-5">
                                    <div className="flex gap-3 items-start">
                                        <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
                                            <Bot className="h-4 w-4" />
                                        </div>
                                        <div className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                                            <h5 className="font-semibold text-indigo-900 dark:text-indigo-300 flex items-center gap-2">
                                                AI Financial Analyst <Sparkles className="h-3 w-3 text-amber-500" />
                                            </h5>
                                            <p>
                                                Kebutuhan terbesar bulan ini ada di <strong>{topNeedsName}</strong> ({formatCurrency(realData.topNeedsCategory?.amount || 0)}),
                                                sedangkan pengeluaran sekunder terbesar ada di <strong>{topWantsName}</strong> ({formatCurrency(realData.topWantsCategory?.amount || 0)}).
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </Card>
                        )
                    })()}

                    <Card className="shadow-sm">
                        <CardHeader className="pb-4 border-b border-slate-100 dark:border-slate-800/60">
                            <CardTitle className="text-xl flex items-center gap-2">
                                <BookOpen className="h-5 w-5 text-indigo-500" />
                                Metodologi &amp; Edukasi
                            </CardTitle>
                            <CardDescription>
                                Transparansi penuh bagaimana skor Anda (atau simulasi Anda) dihitung.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="pt-6 p-0 sm:p-6">
                            <div className="space-y-4">
                                <details className="group border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-950">
                                    <summary className="flex items-center justify-between p-4 font-medium cursor-pointer bg-slate-50 dark:bg-slate-900/50 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors">
                                        <div className="flex items-center gap-3">
                                            <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                                                <PiggyBank className="h-4 w-4" />
                                            </div>
                                            <span>Rasio Tabungan (Bobot 25%)</span>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className={`text-sm font-bold ${simHealth.savingsRate.score >= 60 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                Skor: {simHealth.savingsRate.score}/100
                                            </span>
                                            <span className="text-slate-400 group-open:rotate-90 transition-transform">▶</span>
                                        </div>
                                    </summary>
                                    <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 text-sm space-y-4">
                                        <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg font-mono text-xs overflow-x-auto">
                                            Rumus: (Pemasukan - Proyeksi Beban Bulanan) / Pemasukan
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            Standar ideal menyisihkan <strong>&gt;20%</strong> pendapatan (aturan 50/30/20).
                                        </p>
                                    </div>
                                </details>

                                <details className="group border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-950">
                                    <summary className="flex items-center justify-between p-4 font-medium cursor-pointer bg-slate-50 dark:bg-slate-900/50 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors">
                                        <div className="flex items-center gap-3">
                                            <div className="w-8 h-8 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center">
                                                <CreditCard className="h-4 w-4" />
                                            </div>
                                            <span>Rasio Cicilan Utang &amp; PayLater (DTI) (Bobot 20%)</span>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className={`text-sm font-bold ${simHealth.dti.score >= 60 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                Skor: {simHealth.dti.score}/100
                                            </span>
                                            <span className="text-slate-400 group-open:rotate-90 transition-transform">▶</span>
                                        </div>
                                    </summary>
                                    <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 text-sm space-y-4">
                                        <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg font-mono text-xs overflow-x-auto">
                                            Rumus: (Cicilan Utang + Tagihan PayLater Bulanan) / Pemasukan Bulanan
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            Batas sehat maksimal <strong>30% - 36%</strong> dari pemasukan bersih.
                                        </p>
                                    </div>
                                </details>

                                <details className="group border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-950">
                                    <summary className="flex items-center justify-between p-4 font-medium cursor-pointer bg-slate-50 dark:bg-slate-900/50 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors">
                                        <div className="flex items-center gap-3">
                                            <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center">
                                                <Target className="h-4 w-4" />
                                            </div>
                                            <span>Dana Darurat (Bobot 20%)</span>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className={`text-sm font-bold ${simHealth.emergencyFund.score >= 60 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                Skor: {simHealth.emergencyFund.score}/100
                                            </span>
                                            <span className="text-slate-400 group-open:rotate-90 transition-transform">▶</span>
                                        </div>
                                    </summary>
                                    <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 text-sm space-y-4">
                                        <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg font-mono text-xs overflow-x-auto">
                                            Rumus: Saldo Dompet &apos;Darurat&apos; / Rata-rata Pengeluaran Bulanan
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            Target ideal memiliki dana darurat setara <strong>3 hingga 6 bulan</strong> pengeluaran rutin.
                                        </p>
                                    </div>
                                </details>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    )
}
