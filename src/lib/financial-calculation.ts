/**
 * FINANCIAL HEALTH CALCULATOR & DIAGNOSIS ENGINE
 * Mengakumulasi dan menyinkronkan seluruh data dompet, transaksi, budget/tagihan,
 * utang & PayLater, goals, investasi, dan sumber pemasukan.
 */

export interface FinancialData {
    // Income & Expenses
    monthlyIncome: number
    monthlyExpenses: number
    needsExpenses: number // 50% untuk kebutuhan
    wantsExpenses: number // 30% untuk keinginan

    // Savings
    totalSavings: number
    emergencyFund: number
    monthlySavings: number
    avgMonthlyExpenses?: number

    // Debt & PayLater
    totalDebt: number
    monthlyDebtPayments: number
    creditCardDebt: number

    // Assets & Investments
    totalAssets: number
    investments: number
    retirementSavings: number

    // Insurance & Protection
    hasHealthInsurance: boolean
    hasLifeInsurance: boolean
    hasDisabilityInsurance: boolean

    // Planning
    hasBudget: boolean
    hasFinancialPlan: boolean
    hasRetirementPlan: boolean
    hasWill: boolean

    // Budgets
    budgets: { amount: number; spent: number; categoryName?: string }[]

    // Core Settings
    paydayDate?: number

    // Insights
    topWantsCategory?: { name: string; amount: number }
    topNeedsCategory?: { name: string; amount: number }

    // Synchronized Extended Metrics
    totalWalletBalance?: number
    operasionalBalance?: number
    tabunganBalance?: number
    bisnisBalance?: number
    scheduledSalaryIncome?: number
    actualMonthlyIncome?: number
    incomeSourceTotal?: number
    projectedMonthlyOutflow?: number
    unpaidBudgetObligations?: number
    unpaidDebtObligations?: number
    paylaterRemaining?: number
    paylaterMonthlyPayment?: number
    paylaterCount?: number
    paylaterCreditLimit?: number
    overdueDebtsCount?: number
    activeDebtsCount?: number
    goalsTotalTarget?: number
    goalsTotalCurrent?: number
    activeGoalsCount?: number
    receivablesTotal?: number
    netWorth?: number
    overBudgetCategories?: { name: string; budget: number; spent: number; overrun: number }[]
    upcomingDueDebts?: { name: string; type: string; provider?: string | null; remainingAmount: number; dueDate: string }[]
    walletsCount?: number
    hasEmergencyWallet?: boolean
    hasSavingsWallet?: boolean
    hasSalaryWallet?: boolean
}

export interface FinancialPillarDetail {
    key: 'savingsRate' | 'emergencyFund' | 'dti' | 'budgetAdherence' | 'liquidityCoverage' | 'investmentRatio'
    label: string
    weight: number
    score: number
    category: 'Sangat Sehat' | 'Sehat' | 'Waspada' | 'Bermasalah'
    displayValue: string
    targetLabel: string
    summary: string
    href: string
}

export interface FinancialHealthResult {
    overallScore: number
    status: 'excellent' | 'good' | 'fair' | 'poor' | 'critical'
    categoryLabel: string
    categoryDescription: string

    savingsRate: {
        score: number
        value: number
        status: string
    }
    emergencyFund: {
        score: number
        value: number
        status: string
    }
    dti: {
        score: number
        value: number
        status: string
    }
    budgetAdherence: {
        score: number
        value: number
        status: string
    }
    liquidityCoverage: {
        score: number
        value: number
        status: string
    }
    investmentRatio: {
        score: number
        value: number
        status: string
    }
    pillars: FinancialPillarDetail[]
}

export interface FinancialIssueSolution {
    id: string
    severity: 'critical' | 'warning' | 'info'
    category: string
    title: string
    impact: string
    solutions: string[]
    actionLabel: string
    actionHref: string
}

export interface FinancialDiagnosis {
    overallCategory: string
    overallSummary: string
    strengths: string[]
    issues: FinancialIssueSolution[]
}

function formatRp(n: number): string {
    return `Rp${Math.round(n).toLocaleString('id-ID')}`
}

function scoreSavingsRate(rate: number): number {
    if (rate >= 0.20) return 100
    if (rate >= 0.10) return 60 + ((rate - 0.10) / 0.10) * 40
    if (rate >= 0) return 30 + (rate / 0.10) * 30
    return 0
}

function scoreEmergencyFund(months: number): number {
    if (months >= 6) return 100
    if (months >= 3) return 70 + ((months - 3) / 3) * 30
    if (months >= 1) return 30 + ((months - 1) / 2) * 40
    return Math.max(0, (months / 1) * 30)
}

function scoreDTI(dti: number, hasDebtWithoutIncome: boolean): number {
    if (hasDebtWithoutIncome) return 0
    if (dti <= 0) return 100
    if (dti <= 0.20) return 100 - (dti / 0.20) * 20
    if (dti <= 0.36) return 80 - ((dti - 0.20) / 0.16) * 20
    if (dti <= 0.43) return 60 - ((dti - 0.36) / 0.07) * 30
    return Math.max(0, 30 - ((dti - 0.43) / 0.20) * 30)
}

function scoreBudgetAdherence(budgets: { amount: number; spent: number }[]): number {
    const totalBudget = budgets.reduce((s, b) => s + b.amount, 0)
    if (totalBudget === 0) return 55 // netral jika belum ada budget dibuat
    const overspend = budgets.reduce((s, b) => s + Math.max(0, b.spent - b.amount), 0)
    const ratio = overspend / totalBudget
    return Math.max(0, 100 - ratio * 100)
}

function scoreLiquidityCoverage(liquidBalance: number, remainingObligations: number): { score: number; ratio: number } {
    if (remainingObligations <= 0) {
        return { score: liquidBalance > 0 ? 100 : 75, ratio: liquidBalance > 0 ? 2 : 1 }
    }
    const ratio = liquidBalance / remainingObligations
    if (ratio >= 1.5) return { score: 100, ratio }
    if (ratio >= 1.0) return { score: 75 + ((ratio - 1.0) / 0.5) * 25, ratio }
    if (ratio >= 0.5) return { score: 35 + ((ratio - 0.5) / 0.5) * 40, ratio }
    return { score: Math.max(0, ratio * 70), ratio }
}

function scoreInvestmentRatio(ratio: number): number {
    if (ratio >= 0.30) return 100
    if (ratio >= 0.10) return 50 + ((ratio - 0.10) / 0.20) * 50
    if (ratio > 0) return 20 + (ratio / 0.10) * 30
    return 20
}

const WEIGHTS = {
    savingsRate: 0.25,
    emergencyFund: 0.20,
    dti: 0.20,
    budgetAdherence: 0.15,
    liquidityCoverage: 0.10,
    investmentRatio: 0.10,
}

function getPillarCategory(score: number): 'Sangat Sehat' | 'Sehat' | 'Waspada' | 'Bermasalah' {
    if (score >= 80) return 'Sangat Sehat'
    if (score >= 60) return 'Sehat'
    if (score >= 40) return 'Waspada'
    return 'Bermasalah'
}

export function calculateFinHealthScore(data: FinancialData): FinancialHealthResult {
    const effectiveOutflow =
        data.projectedMonthlyOutflow && data.projectedMonthlyOutflow > data.monthlyExpenses
            ? data.projectedMonthlyOutflow
            : data.monthlyExpenses

    const savingsRateVal =
        data.monthlyIncome > 0
            ? (data.monthlyIncome - effectiveOutflow) / data.monthlyIncome
            : data.monthlyExpenses > 0
                ? -1
                : 0

    const effectiveAvgExpenses =
        data.avgMonthlyExpenses && data.avgMonthlyExpenses > 0
            ? data.avgMonthlyExpenses
            : Math.max(data.monthlyExpenses, effectiveOutflow)
    const emergencyFundMonthsVal = effectiveAvgExpenses > 0 ? data.emergencyFund / effectiveAvgExpenses : 0

    const hasDebtWithoutIncome = data.monthlyIncome <= 0 && (data.monthlyDebtPayments > 0 || data.totalDebt > 0)
    const dtiVal = data.monthlyIncome > 0 ? data.monthlyDebtPayments / data.monthlyIncome : 0

    const budgetsVal = data.budgets || []
    const totalBudgetAmt = budgetsVal.reduce((s, b) => s + b.amount, 0)
    const totalOverspend = budgetsVal.reduce((s, b) => s + Math.max(0, b.spent - b.amount), 0)
    const budgetOverrunRatio = totalBudgetAmt > 0 ? totalOverspend / totalBudgetAmt : 0

    const liquidBalance =
        data.operasionalBalance !== undefined || data.tabunganBalance !== undefined
            ? (data.operasionalBalance || 0) + (data.tabunganBalance || 0) + (data.bisnisBalance || 0)
            : Math.max(0, (data.totalWalletBalance ?? data.totalSavings) - data.emergencyFund)
    const remainingObligations =
        (data.unpaidBudgetObligations || 0) + (data.unpaidDebtObligations || 0)
    const liquidityRes = scoreLiquidityCoverage(liquidBalance, remainingObligations)

    const totalPortfolioBase =
        data.totalAssets > 0 ? data.totalAssets : data.investments + (data.totalWalletBalance ?? data.emergencyFund)
    const investmentRatioVal = totalPortfolioBase > 0 ? data.investments / totalPortfolioBase : 0

    const s1 = scoreSavingsRate(savingsRateVal)
    const s2 = scoreEmergencyFund(emergencyFundMonthsVal)
    let s3 = scoreDTI(dtiVal, hasDebtWithoutIncome)
    // Apply PayLater risk penalty if PayLater overdue or high exposure
    if ((data.overdueDebtsCount || 0) > 0) {
        s3 = Math.max(0, s3 - 15)
    } else if (data.monthlyIncome > 0 && (data.paylaterMonthlyPayment || 0) / data.monthlyIncome > 0.15) {
        s3 = Math.max(0, s3 - 10)
    }

    const s4 = scoreBudgetAdherence(budgetsVal)
    const s5 = liquidityRes.score
    const s6 = scoreInvestmentRatio(investmentRatioVal)

    const overallScore = Math.round(
        s1 * WEIGHTS.savingsRate +
            s2 * WEIGHTS.emergencyFund +
            s3 * WEIGHTS.dti +
            s4 * WEIGHTS.budgetAdherence +
            s5 * WEIGHTS.liquidityCoverage +
            s6 * WEIGHTS.investmentRatio
    )

    const status = getFinancialStatus(overallScore)
    const categoryMeta = getOverallCategoryMeta(status)

    const pillars: FinancialPillarDetail[] = [
        {
            key: 'savingsRate',
            label: 'Rasio Tabungan & Arus Kas',
            weight: 25,
            score: Math.round(s1),
            category: getPillarCategory(s1),
            displayValue: `${(savingsRateVal * 100).toFixed(1)}%`,
            targetLabel: 'Ideal ≥ 20%',
            summary:
                savingsRateVal >= 0.2
                    ? 'Surplus bulanan sehat dan cukup untuk menabung.'
                    : savingsRateVal >= 0
                        ? 'Surplus masih tipis dibanding target 20%.'
                        : 'Arus kas defisit karena beban bulan ini melebihi pemasukan.',
            href: '/reports#akumulasi',
        },
        {
            key: 'emergencyFund',
            label: 'Kecukupan Dana Darurat',
            weight: 20,
            score: Math.round(s2),
            category: getPillarCategory(s2),
            displayValue: `${emergencyFundMonthsVal.toFixed(1)} bln`,
            targetLabel: 'Ideal 3 – 6 bln',
            summary:
                emergencyFundMonthsVal >= 6
                    ? 'Dana darurat sudah mencapai standar ideal 6 bulan pengeluaran.'
                    : emergencyFundMonthsVal >= 3
                        ? 'Sudah melewati batas minimum 3 bulan, lanjutkan ke 6 bulan.'
                        : 'Belum memiliki cadangan 3 bulan di dompet tujuan Darurat.',
            href: '/wallets',
        },
        {
            key: 'dti',
            label: 'Beban Utang & PayLater (DTI)',
            weight: 20,
            score: Math.round(s3),
            category: getPillarCategory(s3),
            displayValue: `${(dtiVal * 100).toFixed(1)}%`,
            targetLabel: 'Ideal ≤ 30% (Maks 36%)',
            summary:
                (data.overdueDebtsCount || 0) > 0
                    ? `Ada ${data.overdueDebtsCount} tagihan jatuh tempo/terlambat.`
                    : dtiVal <= 0.3
                        ? 'Cicilan utang & PayLater masih dalam batas aman.'
                        : 'Beban cicilan bulanan terlalu tinggi terhadap pemasukan.',
            href: '/debts',
        },
        {
            key: 'budgetAdherence',
            label: 'Kepatuhan Budget & Tagihan',
            weight: 15,
            score: Math.round(s4),
            category: getPillarCategory(s4),
            displayValue:
                totalBudgetAmt > 0
                    ? budgetOverrunRatio === 0
                        ? '100% Patuh'
                        : `Over ${(budgetOverrunRatio * 100).toFixed(0)}%`
                    : 'Belum Diatur',
            targetLabel: '0% Over-budget',
            summary:
                totalBudgetAmt === 0
                    ? 'Belum ada alokasi budget/tagihan bulan ini.'
                    : budgetOverrunRatio === 0
                        ? 'Seluruh pengeluaran masih sesuai batas budget.'
                        : `Terdapat kelebihan belanja sebesar ${formatRp(totalOverspend)}.`,
            href: '/budget',
        },
        {
            key: 'liquidityCoverage',
            label: 'Likuiditas Dompet vs Kewajiban',
            weight: 10,
            score: Math.round(s5),
            category: getPillarCategory(s5),
            displayValue:
                remainingObligations > 0 ? `${(liquidityRes.ratio * 100).toFixed(0)}%` : '100% Aman',
            targetLabel: 'Ideal ≥ 100%',
            summary:
                remainingObligations <= 0
                    ? 'Tidak ada sisa tagihan/cicilan tertunda bulan ini.'
                    : liquidityRes.ratio >= 1
                        ? `Saldo dompet likuid (${formatRp(liquidBalance)}) cukup menutup sisa kewajiban (${formatRp(remainingObligations)}).`
                        : `Saldo dompet likuid kurang ${formatRp(remainingObligations - liquidBalance)} untuk menutup sisa kewajiban.`,
            href: '/wallets',
        },
        {
            key: 'investmentRatio',
            label: 'Rasio Aset Investasi',
            weight: 10,
            score: Math.round(s6),
            category: getPillarCategory(s6),
            displayValue: `${(investmentRatioVal * 100).toFixed(1)}%`,
            targetLabel: 'Ideal ≥ 10% – 30%',
            summary:
                investmentRatioVal >= 0.1
                    ? 'Sebagian kekayaan sudah diputar pada aset produktif.'
                    : 'Porsi aset investasi masih minim dibanding total kekayaan.',
            href: '/investments',
        },
    ]

    return {
        overallScore,
        status,
        categoryLabel: categoryMeta.label,
        categoryDescription: categoryMeta.description,
        savingsRate: {
            score: Math.round(s1),
            value: savingsRateVal,
            status: getDimensionStatus(s1),
        },
        emergencyFund: {
            score: Math.round(s2),
            value: emergencyFundMonthsVal,
            status: getDimensionStatus(s2),
        },
        dti: {
            score: Math.round(s3),
            value: dtiVal,
            status: getDimensionStatus(s3),
        },
        budgetAdherence: {
            score: Math.round(s4),
            value: budgetOverrunRatio,
            status: getDimensionStatus(s4),
        },
        liquidityCoverage: {
            score: Math.round(s5),
            value: liquidityRes.ratio,
            status: getDimensionStatus(s5),
        },
        investmentRatio: {
            score: Math.round(s6),
            value: investmentRatioVal,
            status: getDimensionStatus(s6),
        },
        pillars,
    }
}

export function diagnoseFinancialHealth(
    data: FinancialData,
    result: FinancialHealthResult
): FinancialDiagnosis {
    const strengths: string[] = []
    const issues: FinancialIssueSolution[] = []

    const effectiveOutflow =
        data.projectedMonthlyOutflow && data.projectedMonthlyOutflow > data.monthlyExpenses
            ? data.projectedMonthlyOutflow
            : data.monthlyExpenses
    const remainingObligations =
        (data.unpaidBudgetObligations || 0) + (data.unpaidDebtObligations || 0)
    const liquidBalance =
        data.operasionalBalance !== undefined || data.tabunganBalance !== undefined
            ? (data.operasionalBalance || 0) + (data.tabunganBalance || 0) + (data.bisnisBalance || 0)
            : Math.max(0, (data.totalWalletBalance ?? data.totalSavings) - data.emergencyFund)

    // 1. Cashflow / Surplus vs Deficit
    if (data.monthlyIncome <= 0) {
        issues.push({
            id: 'no-income-data',
            severity: 'critical',
            category: 'Pemasukan & Gajian',
            title: 'Belum Ada Data Pemasukan / Jadwal Gajian',
            impact: 'Skor rasio tabungan dan DTI tidak bisa optimal karena belum ada pemasukan yang tercatat atau terjadwal.',
            solutions: [
                'Aktifkan fitur "Pemasukan Gajian" pada dompet utama Anda di halaman Dompet agar gaji tercatat otomatis setiap bulan.',
                'Atau catat transaksi pemasukan bulan ini di halaman Transaksi.',
            ],
            actionLabel: 'Atur Gajian di Dompet',
            actionHref: '/wallets',
        })
    } else if (effectiveOutflow > data.monthlyIncome) {
        const deficit = effectiveOutflow - data.monthlyIncome
        issues.push({
            id: 'cashflow-deficit',
            severity: 'critical',
            category: 'Arus Kas Defisit',
            title: `Proyeksi Beban Bulanan Melebihi Pemasukan (${formatRp(deficit)})`,
            impact: `Total akumulasi pengeluaran + sisa tagihan + cicilan (${formatRp(effectiveOutflow)}) lebih besar daripada pemasukan (${formatRp(data.monthlyIncome)}).`,
            solutions: [
                data.topWantsCategory?.name
                    ? `Pangkas kategori keinginan terbesar "${data.topWantsCategory.name}" (${formatRp(data.topWantsCategory.amount)}) minimal ${formatRp(Math.min(deficit, data.topWantsCategory.amount))}.`
                    : 'Hentikan sementara pengeluaran non-esensial (keinginan) hingga akhir siklus gajian.',
                'Tinjau ulang pos Budget yang belum terpakai dan hentikan penambahan cicilan/PayLater baru bulan ini.',
            ],
            actionLabel: 'Lihat Akumulasi Pengeluaran',
            actionHref: '/reports#akumulasi',
        })
    } else if (result.savingsRate.value >= 0.2) {
        strengths.push(
            `Surplus arus kas sangat baik (${(result.savingsRate.value * 100).toFixed(1)}% dari pemasukan).`
        )
    } else if (result.savingsRate.value < 0.1) {
        const targetSave = data.monthlyIncome * 0.2
        const currentSave = Math.max(0, data.monthlyIncome - effectiveOutflow)
        issues.push({
            id: 'low-savings-rate',
            severity: 'warning',
            category: 'Rasio Tabungan',
            title: `Rasio Tabungan Masih Rendah (${(result.savingsRate.value * 100).toFixed(1)}%)`,
            impact: `Anda baru menyisihkan ${formatRp(currentSave)} dari target ideal 20% (${formatRp(targetSave)}).`,
            solutions: [
                `Sisihkan minimal ${formatRp(Math.max(0, targetSave - currentSave))} tambahan langsung saat gajian masuk ke dompet Tabungan.`,
                'Gunakan prinsip "Pay Yourself First" dengan transfer otomatis ke dompet tujuan Tabungan atau Goals.',
            ],
            actionLabel: 'Transfer ke Tabungan',
            actionHref: '/wallets',
        })
    }

    // 2. Wallet Liquidity vs Remaining Obligations
    if (remainingObligations > 0 && liquidBalance < remainingObligations) {
        const shortfall = remainingObligations - liquidBalance
        issues.push({
            id: 'liquidity-shortfall',
            severity: 'critical',
            category: 'Likuiditas Dompet',
            title: `Saldo Dompet Likuid Kurang ${formatRp(shortfall)} untuk Sisa Kewajiban`,
            impact: `Sisa tagihan budget & cicilan bulan ini sebesar ${formatRp(remainingObligations)}, sedangkan saldo operasional/tabungan baru ${formatRp(liquidBalance)}.`,
            solutions: [
                'Prioritaskan pembayaran tagihan wajib dan cicilan yang paling dekat jatuh tempo terlebih dahulu.',
                'Jika ada tagihan PayLater yang memberatkan bulan ini, gunakan fitur "Ubah ke Cicilan" atau "Bayar Minimum" agar arus kas tidak macet.',
                'Hindari pengeluaran konsumtif sebelum pemasukan/gajian berikutnya masuk.',
            ],
            actionLabel: 'Cek Kewajiban & PayLater',
            actionHref: '/debts',
        })
    } else if (remainingObligations > 0) {
        strengths.push('Saldo dompet likuid mencukupi seluruh sisa budget/tagihan dan cicilan bulan ini.')
    }

    // 3. PayLater Risk & Overdue
    if ((data.overdueDebtsCount || 0) > 0) {
        issues.push({
            id: 'overdue-debt',
            severity: 'critical',
            category: 'Jatuh Tempo & Denda',
            title: `${data.overdueDebtsCount} Tagihan Utang/PayLater Sudah Jatuh Tempo`,
            impact: 'Keterlambatan memicu denda bunga harian/bulanan yang terus menggerus saldo dompet Anda.',
            solutions: [
                'Segera bayar tagihan yang melewati tanggal tempo dari dompet Operasional Anda.',
                'Jika dana belum penuh, gunakan opsi Bayar Minimum / Nominal Bebas atau Konversi Cicilan pada PayLater untuk mencegah denda membengkak.',
            ],
            actionLabel: 'Bayar Tagihan Sekarang',
            actionHref: '/debts',
        })
    }

    const paylaterRatio = data.monthlyIncome > 0 ? (data.paylaterMonthlyPayment || 0) / data.monthlyIncome : 0
    if ((data.paylaterCount || 0) > 0 && (paylaterRatio > 0.15 || ((data.paylaterCreditLimit || 0) > 0 && (data.paylaterRemaining || 0) / (data.paylaterCreditLimit || 1) > 0.7))) {
        issues.push({
            id: 'paylater-high-exposure',
            severity: 'warning',
            category: 'Risiko PayLater',
            title: `Beban PayLater Tinggi (${formatRp(data.paylaterRemaining || 0)} sisa tagihan)`,
            impact: `Tagihan PayLater bulanan (${formatRp(data.paylaterMonthlyPayment || 0)}) mengambil ${(paylaterRatio * 100).toFixed(1)}% dari pemasukan atau utilisasi limit >70%.`,
            solutions: [
                'Bekukan penggunaan PayLater untuk belanja baru sampai sisa tagihan turun di bawah 30% limit.',
                'Lakukan percepatan pelunasan penuh pada nominal PayLater terkecil (metode Snowball) saat ada bonus/surplus dompet.',
            ],
            actionLabel: 'Kelola PayLater',
            actionHref: '/debts',
        })
    }

    // 4. Debt-to-Income Ratio (DTI)
    if (result.dti.value > 0.36) {
        const excessDebt = data.monthlyDebtPayments - data.monthlyIncome * 0.3
        issues.push({
            id: 'high-dti',
            severity: result.dti.value > 0.43 ? 'critical' : 'warning',
            category: 'Rasio Utang (DTI)',
            title: `Rasio Cicilan Utang Tinggi (${(result.dti.value * 100).toFixed(1)}%)`,
            impact: `Total cicilan (${formatRp(data.monthlyDebtPayments)}/bln) melebihi batas aman bank sebesar 36% dari pemasukan.`,
            solutions: [
                `Targetkan pengurangan beban cicilan minimal ${formatRp(Math.max(0, excessDebt))}/bln dengan melunasi utang berbunga paling tinggi terlebih dahulu (Avalanche).`,
                'Jangan mengambil kredit, pinjol, atau PayLater baru hingga DTI kembali di bawah 30%.',
            ],
            actionLabel: 'Atur Pelunasan Utang',
            actionHref: '/debts',
        })
    } else if (data.totalDebt === 0) {
        strengths.push('Bebas utang dan PayLater — beban cicilan bulanan 0%.')
    } else if (result.dti.value <= 0.25) {
        strengths.push(`Rasio cicilan utang terkendali di ${(result.dti.value * 100).toFixed(1)}% (di bawah batas aman 30%).`)
    }

    // 5. Emergency Fund
    if (result.emergencyFund.value < 3) {
        const monthlyBase = data.avgMonthlyExpenses && data.avgMonthlyExpenses > 0 ? data.avgMonthlyExpenses : data.monthlyExpenses
        const target3 = monthlyBase * 3
        const gap = Math.max(0, target3 - data.emergencyFund)
        issues.push({
            id: 'low-emergency-fund',
            severity: result.emergencyFund.value < 1 ? 'critical' : 'warning',
            category: 'Dana Darurat',
            title: !data.hasEmergencyWallet
                ? 'Belum Memiliki Dompet Khusus Dana Darurat'
                : `Dana Darurat Baru ${result.emergencyFund.value.toFixed(1)} Bulan (Target Min. 3 Bulan)`,
            impact:
                gap > 0
                    ? `Masih dibutuhkan cadangan sebesar ${formatRp(gap)} untuk mencapai batas aman minimum 3 bulan pengeluaran.`
                    : 'Tanpa dompet khusus Darurat, dana darurat berisiko tercampur dan terpakai untuk belanja harian.',
            solutions: [
                !data.hasEmergencyWallet
                    ? 'Buat atau ubah satu dompet dengan tujuan "Dana Darurat" agar terpisah dari dompet Operasional.'
                    : `Transfer rutin ${formatRp(Math.max(100000, Math.round(data.monthlyIncome * 0.1)))}/bulan ke dompet Dana Darurat.`,
                'Simpan dana darurat di instrumen likuid yang mudah dicairkan sewaktu-waktu.',
            ],
            actionLabel: 'Kelola Dompet Darurat',
            actionHref: '/wallets',
        })
    } else {
        strengths.push(`Dana darurat sudah aman untuk ${result.emergencyFund.value.toFixed(1)} bulan pengeluaran.`)
    }

    // 6. Budget Overrun / Missing Budget
    if ((data.overBudgetCategories?.length || 0) > 0) {
        const topOver = data.overBudgetCategories![0]
        issues.push({
            id: 'budget-overrun',
            severity: 'warning',
            category: 'Anggaran / Tagihan',
            title: `${data.overBudgetCategories!.length} Kategori Melebihi Budget (Terbesar: ${topOver.name})`,
            impact: `Kategori "${topOver.name}" sudah terpakai ${formatRp(topOver.spent)} dari batas ${formatRp(topOver.budget)} (over ${formatRp(topOver.overrun)}).`,
            solutions: [
                `Hentikan sementara pengeluaran di kategori "${topOver.name}" hingga bulan berganti.`,
                'Evaluasi apakah batas budget kategori ini terlalu kecil dan perlu disesuaikan bulan depan.',
            ],
            actionLabel: 'Cek Halaman Budget',
            actionHref: '/budget',
        })
    } else if ((data.budgets?.length || 0) === 0) {
        issues.push({
            id: 'no-budget',
            severity: 'info',
            category: 'Perencanaan Anggaran',
            title: 'Belum Ada Budget & Tagihan Bulanan yang Diatur',
            impact: 'Tanpa batas budget per kategori, pengeluaran harian lebih sulit dikontrol dan tidak terpantau di skor kepatuhan anggaran.',
            solutions: [
                'Buat alokasi budget untuk kategori pengeluaran utama (Makan, Transportasi, Tagihan Rutin) di halaman Budget.',
            ],
            actionLabel: 'Buat Budget Sekarang',
            actionHref: '/budget',
        })
    } else {
        strengths.push('Disiplin menjaga seluruh pos budget & tagihan tanpa melebihi batas.')
    }

    // 7. Investments & Wallet Setup
    if (data.investments <= 0) {
        issues.push({
            id: 'no-investment',
            severity: 'info',
            category: 'Investasi & Pertumbuhan Aset',
            title: 'Belum Ada Aset Investasi Tercatat',
            impact: 'Seluruh dana mengendap di kas/tabungan sehingga nilainya berisiko tergerus inflasi jangka panjang.',
            solutions: [
                'Setelah dana darurat minimal 3 bulan aman, mulai alokasikan 10%–15% pemasukan ke instrumen rendah risiko (Reksa Dana Pasar Uang / Deposito) dan catat dari dompet.',
            ],
            actionLabel: 'Catat Investasi',
            actionHref: '/investments',
        })
    } else if (result.investmentRatio.value >= 0.1) {
        strengths.push(`Portofolio investasi aktif (${(result.investmentRatio.value * 100).toFixed(1)}% dari total aset).`)
    }

    if (!data.hasSalaryWallet && (data.walletsCount || 0) > 0) {
        issues.push({
            id: 'no-salary-wallet',
            severity: 'info',
            category: 'Otomasi Pemasukan',
            title: 'Pemasukan Gajian Dompet Belum Diaktifkan',
            impact: 'Mengaktifkan gajian di dompet membantu sinkronisasi otomatis tanggal gajian, burn-rate, dan proyeksi surplus bulanan.',
            solutions: [
                'Buka halaman Dompet lalu klik "Atur Gajian" untuk menjadwalkan pemasukan rutin langsung ke dompet tujuan.',
            ],
            actionLabel: 'Atur Gajian Dompet',
            actionHref: '/wallets',
        })
    }

    // Sort issues: critical -> warning -> info
    const order = { critical: 0, warning: 1, info: 2 }
    issues.sort((a, b) => order[a.severity] - order[b.severity])

    const overallSummary =
        result.status === 'excellent'
            ? 'Kondisi keuangan Anda sangat sehat dan tersinkronisasi dengan baik. Pertahankan surplus kas dan lanjutkan pengembangan aset investasi.'
            : result.status === 'good'
                ? 'Kondisi keuangan Anda berada pada kategori Sehat/Stabil. Selesaikan beberapa catatan minor di bawah untuk mencapai level Prima.'
                : result.status === 'fair'
                    ? 'Keuangan Anda cukup terkendali namun berada di zona Waspada. Perbaiki pos yang masih lemah sebelum menimbulkan defisit.'
                    : result.status === 'poor'
                        ? 'Keuangan Anda terdeteksi Rentan/Bermasalah pada beberapa pilar utama. Ikuti langkah solusi prioritas di bawah sesegera mungkin.'
                        : 'Keuangan Anda dalam kondisi Kritis (Darurat Finansial). Segera hentikan pengeluaran non-esensial dan jalankan solusi prioritas di bawah.'

    return {
        overallCategory: result.categoryLabel,
        overallSummary,
        strengths,
        issues,
    }
}

function getDimensionStatus(score: number): string {
    if (score >= 80) return 'Excellent'
    if (score >= 60) return 'Good'
    if (score >= 40) return 'Fair'
    return 'Poor'
}

function getOverallCategoryMeta(status: FinancialHealthResult['status']) {
    switch (status) {
        case 'excellent':
            return {
                label: 'Sangat Sehat (Prima)',
                description: 'Arus kas surplus, dana darurat kuat, utang aman, dan aset bertumbuh.',
            }
        case 'good':
            return {
                label: 'Sehat (Stabil)',
                description: 'Fondasi keuangan sudah baik, masih ada ruang optimasi di beberapa pilar.',
            }
        case 'fair':
            return {
                label: 'Waspada (Cukup)',
                description: 'Ada tekanan pada arus kas, budget, utang/PayLater, atau cadangan darurat.',
            }
        case 'poor':
            return {
                label: 'Rentan (Bermasalah)',
                description: 'Beberapa pilar finansial berisiko tinggi dan memerlukan penyesuaian segera.',
            }
        case 'critical':
            return {
                label: 'Kritis (Darurat Finansial)',
                description: 'Risiko defisit atau gagal bayar tinggi; butuh langkah penyelamatan segera.',
            }
    }
}

function getFinancialStatus(score: number): 'excellent' | 'good' | 'fair' | 'poor' | 'critical' {
    if (score >= 80) return 'excellent'
    if (score >= 65) return 'good'
    if (score >= 50) return 'fair'
    if (score >= 35) return 'poor'
    return 'critical'
}

/**
 * 50/30/20 RULE CALCULATOR
 */
export function calculate503020Rule(monthlyIncome: number) {
    return {
        needs: monthlyIncome * 0.5,
        wants: monthlyIncome * 0.3,
        savings: monthlyIncome * 0.2,
        breakdown: {
            needs: 'Sewa/hipotek, utilitas, makanan, transportasi, asuransi, pembayaran minimum utang',
            wants: 'Hiburan, makan di luar, hobi, liburan, belanja non-esensial',
            savings: 'Dana darurat, investasi, tabungan pensiun, pelunasan utang tambahan',
        },
    }
}

export function calculateEmergencyFundTarget(
    monthlyExpenses: number,
    riskProfile: 'low' | 'medium' | 'high' = 'medium'
) {
    const monthsMap = {
        low: { min: 3, ideal: 6 },
        medium: { min: 6, ideal: 9 },
        high: { min: 9, ideal: 12 },
    }
    const target = monthsMap[riskProfile]
    return {
        minimum: monthlyExpenses * target.min,
        ideal: monthlyExpenses * target.ideal,
        monthlyContribution: monthlyExpenses * 0.2,
        timeToReachMinimum: Math.ceil(target.min / 0.2),
    }
}

export function calculateDTI(monthlyDebtPayments: number, monthlyIncome: number) {
    const dti = monthlyIncome > 0 ? (monthlyDebtPayments / monthlyIncome) * 100 : 0
    let status = ''
    let maxBorrowingCapacity = 0
    let recommendation = ''

    if (dti <= 28) {
        status = 'Excellent'
        maxBorrowingCapacity = monthlyIncome * 0.36 - monthlyDebtPayments
        recommendation = 'DTI sangat sehat. Anda memenuhi syarat untuk sebagian besar pinjaman'
    } else if (dti <= 36) {
        status = 'Good'
        maxBorrowingCapacity = monthlyIncome * 0.36 - monthlyDebtPayments
        recommendation = 'DTI dalam batas sehat. Pertahankan dan hindari utang baru'
    } else if (dti <= 43) {
        status = 'Fair'
        maxBorrowingCapacity = monthlyIncome * 0.43 - monthlyDebtPayments
        recommendation = 'DTI mulai tinggi. Fokus pada pelunasan utang sebelum mengambil pinjaman baru'
    } else if (dti <= 50) {
        status = 'Poor'
        maxBorrowingCapacity = 0
        recommendation = 'DTI tinggi. Prioritaskan pelunasan utang. Hindari utang baru'
    } else {
        status = 'Critical'
        maxBorrowingCapacity = 0
        recommendation = 'DTI kritis! Segera konsultasi dengan financial advisor untuk restrukturisasi utang'
    }

    return {
        dti,
        status,
        maxBorrowingCapacity,
        recommendation,
        industryStandards: {
            frontEndDTI: '≤28% (biaya perumahan)',
            backEndDTI: '≤36% (total utang)',
            fhaLoan: '≤43% (maksimum untuk FHA loan)',
            conventional: '≤36-43% (tergantung lender)',
        },
    }
}
