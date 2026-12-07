'use client'

import { useState, useEffect, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
    DialogDescription,
} from '@/components/ui/dialog'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import {
    Plus,
    CreditCard,
    Trash2,
    Edit,
    AlertTriangle,
    TrendingDown,
    Calendar,
    Percent,
    RefreshCw,
    BadgePercent,
    Banknote,
    Car,
    Home,
    ShoppingBag,
    Smartphone,
    Users,
    Building,
    HandCoins,
    Wallet,
    ArrowUpFromLine,
    ArrowDownToLine,
    AlertCircle,
    CheckCircle,
    Coins,
    Zap,
    Layers,
    ShieldAlert,
} from 'lucide-react'
import { formatCurrency } from '@/lib/utils'
import { cn } from '@/lib/utils'

interface Debt {
    id: string
    name: string
    debtType: string
    type: string
    totalAmount: number
    remainingAmount: number
    monthlyPayment: number
    interestRate: number | null
    dueDate: string | null
    provider?: string | null
    creditLimit?: number | null
    paymentScheme?: string | null
    tenorMonths?: number | null
    paidInstallments?: number
    adminFee?: number | null
    billingDay?: number | null
    lateFeeRate?: number | null
    minPaymentPercent?: number | null
    createdAt: string
}

interface Wallet {
    id: string
    name: string
    type: string
    balance?: number
}

interface PayLaterSummary extends DebtSummary {
    totalCreditLimit: number
    utilizationPct: number
    activeCount: number
}


interface DebtSummary {
    totalRemainingAmount: number
    totalMonthlyPayment: number
    totalOriginalAmount: number
    count: number
}

const DEBT_TYPES = [
    { value: 'kpr', label: 'KPR (Kredit Pemilikan Rumah)', icon: Home, color: 'text-blue-600', bg: 'bg-blue-100' },
    { value: 'kta', label: 'KTA (Kredit Tanpa Agunan)', icon: Banknote, color: 'text-purple-600', bg: 'bg-purple-100' },
    { value: 'kartu_kredit', label: 'Kartu Kredit', icon: CreditCard, color: 'text-red-600', bg: 'bg-red-100' },
    { value: 'cicilan_kendaraan', label: 'Cicilan Kendaraan', icon: Car, color: 'text-amber-600', bg: 'bg-amber-100' },
    { value: 'pinjol', label: 'Pinjaman Online (Pinjol)', icon: Smartphone, color: 'text-orange-600', bg: 'bg-orange-100' },
    { value: 'cicilan_barang', label: 'Cicilan Barang/Elektronik', icon: ShoppingBag, color: 'text-teal-600', bg: 'bg-teal-100' },
    { value: 'lainnya', label: 'Utang Lainnya', icon: BadgePercent, color: 'text-gray-600', bg: 'bg-gray-100' },
]


const RECEIVABLE_TYPES = [
    { value: 'teman', label: 'Teman/Keluarga', icon: Users, color: 'text-blue-600', bg: 'bg-blue-100' },
    { value: 'kasbon', label: 'Kasbon Karyawan/Pekerjaan', icon: Building, color: 'text-indigo-600', bg: 'bg-indigo-100' },
    { value: 'pinjaman', label: 'Pinjaman Pribadi', icon: HandCoins, color: 'text-emerald-600', bg: 'bg-emerald-100' },
    { value: 'lainnya', label: 'Piutang Lainnya', icon: Wallet, color: 'text-gray-600', bg: 'bg-gray-100' },
]

const getReceivableTypeInfo = (type: string) => {
    return RECEIVABLE_TYPES.find(t => t.value === type) || RECEIVABLE_TYPES[RECEIVABLE_TYPES.length - 1]
}

const getDebtTypeInfo = (type: string) => {
    return DEBT_TYPES.find(t => t.value === type) || DEBT_TYPES[DEBT_TYPES.length - 1]
}

const PAYLATER_PROVIDERS = [
    'SPayLater',
    'GoPay Later',
    'Kredivo',
    'Akulaku',
    'OVO PayLater',
    'Indodana',
    'Traveloka PayLater',
    'Atome',
    'Blibli PayLater',
    'Lainnya',
]

const PAYLATER_SCHEMES = [
    { value: 'bayar_nanti', label: 'Bayar Bulan Depan (BNPL 1x)' },
    { value: 'cicilan', label: 'Cicilan Tetap (3 / 6 / 12+ bln)' },
    { value: 'fleksibel', label: 'Fleksibel / Revolving' },
]

const EMPTY_FORM = {
    name: '',
    type: '',
    totalAmount: '',
    remainingAmount: '',
    monthlyPayment: '',
    interestRate: '',
    dueDate: '',
    walletId: '',
    provider: 'SPayLater',
    creditLimit: '',
    paymentScheme: 'cicilan',
    tenorMonths: '3',
    paidInstallments: '0',
    adminFee: '',
    billingDay: '25',
    lateFeeRate: '5',
    minPaymentPercent: '10',
}

export default function DebtsPage() {
    const { data: session } = useSession()
    const user = session?.user
    const { toast } = useToast()

    const [debts, setDebts] = useState<Debt[]>([])
    const [wallets, setWallets] = useState<Wallet[]>([])
    const [summary, setSummary] = useState<DebtSummary | null>(null)
    const [paylaterSummary, setPaylaterSummary] = useState<PayLaterSummary | null>(null)
    const [receivableSummary, setReceivableSummary] = useState<DebtSummary | null>(null)
    const [activeTab, setActiveTab] = useState<'debt' | 'paylater' | 'receivable'>('debt')
    const [loading, setLoading] = useState(true)
    const [isRefreshing, setIsRefreshing] = useState(false)

    const [showForm, setShowForm] = useState(false)
    const [editingDebt, setEditingDebt] = useState<Debt | null>(null)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [showPayForm, setShowPayForm] = useState(false)
    const [showInstallmentForm, setShowInstallmentForm] = useState(false)
    const [installmentAmount, setInstallmentAmount] = useState('')
    const [payingDebt, setPayingDebt] = useState<Debt | null>(null)
    const [selectedWalletId, setSelectedWalletId] = useState('')
    const [form, setForm] = useState(EMPTY_FORM)

    // PayLater flexible payment modal state
    const [paylaterTarget, setPaylaterTarget] = useState<Debt | null>(null)
    const [paylaterMode, setPaylaterMode] = useState<'installment' | 'minimum' | 'partial' | 'full' | 'convert_installment'>('installment')
    const [paylaterAmount, setPaylaterAmount] = useState('')
    const [paylaterFee, setPaylaterFee] = useState('')
    const [paylaterDiscount, setPaylaterDiscount] = useState('')
    const [paylaterWalletId, setPaylaterWalletId] = useState('')
    const [convertTenor, setConvertTenor] = useState('6')
    const [convertInterest, setConvertInterest] = useState('2.5')
    const [convertFee, setConvertFee] = useState('0')
    const [isProcessingPaylater, setIsProcessingPaylater] = useState(false)

    const fetchDebts = useCallback(async () => {
        if (!user?.id) return
        try {
            const [debtsRes, walletsRes] = await Promise.all([
                fetch(`/api/debts?t=${Date.now()}`, { cache: 'no-store' }),
                fetch(`/api/wallets?userId=${user.id}&t=${Date.now()}`, { cache: 'no-store' })
            ])
            
            if (debtsRes.ok) {
                const data = await debtsRes.json()
                setDebts(data.debts || [])
                setSummary(data.summary)
                setPaylaterSummary(data.paylaterSummary || null)
                setReceivableSummary(data.receivableSummary)
            }
            if (walletsRes.ok) {
                const wData = await walletsRes.json()
                setWallets(wData.wallets || [])
            }
        } catch (error) {
            console.error('Error fetching debts:', error)
            toast({ title: 'Error', description: 'Gagal memuat data utang', variant: 'destructive' })
        } finally {
            setLoading(false)
            setIsRefreshing(false)
        }
    }, [user, toast])

    useEffect(() => {
        const timer = setTimeout(() => fetchDebts(), 0)
        return () => clearTimeout(timer)
    }, [fetchDebts])

    const handleRefresh = () => {
        setIsRefreshing(true)
        fetchDebts()
    }

    const openAddForm = () => {
        setEditingDebt(null)
        setForm({
            ...EMPTY_FORM,
            type: activeTab === 'paylater' ? 'paylater' : activeTab === 'debt' ? 'kartu_kredit' : 'teman',
        })
        setShowForm(true)
    }

    const openEditForm = (debt: Debt) => {
        setEditingDebt(debt)
        setForm({
            name: debt.name,
            type: debt.type,
            totalAmount: debt.totalAmount.toString(),
            remainingAmount: debt.remainingAmount.toString(),
            monthlyPayment: debt.monthlyPayment.toString(),
            interestRate: debt.interestRate?.toString() || '',
            dueDate: debt.dueDate ? new Date(debt.dueDate).toISOString().split('T')[0] : '',
            walletId: '',
            provider: debt.provider || 'SPayLater',
            creditLimit: debt.creditLimit?.toString() || '',
            paymentScheme: debt.paymentScheme || 'cicilan',
            tenorMonths: debt.tenorMonths?.toString() || '3',
            paidInstallments: (debt.paidInstallments ?? 0).toString(),
            adminFee: debt.adminFee?.toString() || '',
            billingDay: debt.billingDay?.toString() || '25',
            lateFeeRate: debt.lateFeeRate?.toString() || '5',
            minPaymentPercent: debt.minPaymentPercent?.toString() || '10',
        })
        setShowForm(true)
    }

    const openPaylaterModal = (debt: Debt) => {
        setPaylaterTarget(debt)
        setPaylaterMode('installment')
        const defaultAmt = Math.min(debt.monthlyPayment, debt.remainingAmount)
        setPaylaterAmount(defaultAmt.toString())
        setPaylaterFee('')
        setPaylaterDiscount('')
        setPaylaterWalletId(wallets[0]?.id || '')
        setConvertTenor('6')
        setConvertInterest(debt.interestRate?.toString() || '2.5')
        setConvertFee('0')
    }

    const handlePaylaterModeChange = (mode: 'installment' | 'minimum' | 'partial' | 'full' | 'convert_installment') => {
        setPaylaterMode(mode)
        if (!paylaterTarget) return
        if (mode === 'installment') {
            setPaylaterAmount(Math.min(paylaterTarget.monthlyPayment, paylaterTarget.remainingAmount).toString())
        } else if (mode === 'minimum') {
            const pct = paylaterTarget.minPaymentPercent || 10
            const minReq = Math.min(
                paylaterTarget.remainingAmount,
                Math.max(50000, Math.ceil(paylaterTarget.remainingAmount * (pct / 100)))
            )
            setPaylaterAmount(minReq.toString())
        } else if (mode === 'partial') {
            setPaylaterAmount('')
        } else if (mode === 'full') {
            setPaylaterAmount(paylaterTarget.remainingAmount.toString())
        }
    }

    const handlePaylaterSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!paylaterTarget) return
        setIsProcessingPaylater(true)
        try {
            const payload =
                paylaterMode === 'convert_installment'
                    ? {
                          mode: paylaterMode,
                          newTenorMonths: parseInt(convertTenor || '6', 10),
                          monthlyInterestRate: parseFloat(convertInterest || '0'),
                          conversionFee: parseFloat(convertFee.replace(/\D/g, '') || '0'),
                      }
                    : {
                          mode: paylaterMode,
                          walletId: paylaterWalletId,
                          amount: paylaterAmount ? parseFloat(paylaterAmount.replace(/\D/g, '')) : undefined,
                          feeAmount: paylaterFee ? parseFloat(paylaterFee.replace(/\D/g, '')) : 0,
                          earlyPayoffDiscount: paylaterDiscount ? parseFloat(paylaterDiscount.replace(/\D/g, '')) : 0,
                      }

            const res = await fetch(`/api/debts/${paylaterTarget.id}/paylater-payment`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Gagal memproses PayLater')

            toast({
                title: 'Berhasil',
                description:
                    paylaterMode === 'convert_installment'
                        ? `Tagihan berhasil dikonversi ke cicilan ${convertTenor} bulan.`
                        : `Pembayaran PayLater berhasil diproses & saldo dompet diperbarui.`,
            })
            setPaylaterTarget(null)
            await fetchDebts()
        } catch (error: unknown) {
            toast({
                title: 'Error',
                description: error instanceof Error ? error.message : 'Gagal memproses pembayaran PayLater',
                variant: 'destructive',
            })
        } finally {
            setIsProcessingPaylater(false)
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!user?.id) return
        setIsSubmitting(true)

        const isPayLater = activeTab === 'paylater' || form.type === 'paylater'
        const rawPrincipal = parseInt(form.totalAmount.replace(/\D/g, '') || '0', 10)
        const tenorNum = isPayLater
            ? form.paymentScheme === 'bayar_nanti'
                ? 1
                : Math.max(1, parseInt(form.tenorMonths || '1', 10))
            : 1
        const monthlyRate = parseFloat(form.interestRate || '0') || 0
        const adminFeeNum = parseInt(form.adminFee.replace(/\D/g, '') || '0', 10)

        let computedTotal = rawPrincipal
        let computedMonthly = parseInt(form.monthlyPayment.replace(/\D/g, '') || '0', 10)
        let computedRemaining = parseInt(form.remainingAmount.replace(/\D/g, '') || '0', 10)

        if (isPayLater && !editingDebt && rawPrincipal > 0) {
            computedTotal = Math.round(rawPrincipal + rawPrincipal * (monthlyRate / 100) * tenorNum + adminFeeNum)
            computedRemaining = form.remainingAmount
                ? parseInt(form.remainingAmount.replace(/\D/g, '') || '0', 10)
                : computedTotal
            computedMonthly = form.monthlyPayment
                ? parseInt(form.monthlyPayment.replace(/\D/g, '') || '0', 10)
                : Math.ceil(computedRemaining / tenorNum)
        }

        const payload = {
            name: form.name,
            type: isPayLater ? 'paylater' : form.type,
            debtType: activeTab === 'receivable' ? 'receivable' : 'debt',
            totalAmount: computedTotal,
            remainingAmount: computedRemaining,
            monthlyPayment: computedMonthly,
            interestRate: form.interestRate || null,
            dueDate: form.dueDate || null,
            walletId: form.walletId && form.walletId !== 'none' ? form.walletId : null,
            ...(isPayLater
                ? {
                      provider: form.provider,
                      creditLimit: form.creditLimit ? form.creditLimit.replace(/\D/g, '') : null,
                      paymentScheme: form.paymentScheme,
                      tenorMonths: tenorNum,
                      paidInstallments: parseInt(form.paidInstallments || '0', 10) || 0,
                      adminFee: adminFeeNum || null,
                      billingDay: parseInt(form.billingDay || '25', 10),
                      lateFeeRate: form.lateFeeRate || null,
                      minPaymentPercent: form.minPaymentPercent || null,
                  }
                : {}),
        }

        try {
            const url = editingDebt ? `/api/debts/${editingDebt.id}` : '/api/debts'
            const method = editingDebt ? 'PUT' : 'POST'
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            })

            if (!res.ok) {
                const err = await res.json()
                throw new Error(err.error || 'Terjadi kesalahan')
            }

            toast({
                title: 'Berhasil',
                description: editingDebt
                    ? (activeTab === 'paylater' ? 'Tagihan PayLater berhasil diperbarui' : activeTab === 'debt' ? 'Data utang berhasil diperbarui' : 'Data piutang berhasil diperbarui')
                    : (activeTab === 'paylater' ? 'Tagihan PayLater berhasil ditambahkan' : activeTab === 'debt' ? 'Utang baru berhasil ditambahkan' : 'Piutang baru berhasil ditambahkan'),
            })
            setShowForm(false)
            await fetchDebts()
        } catch (error: unknown) {
            toast({
                title: 'Error',
                description: error instanceof Error ? error.message : 'Gagal menyimpan data',
                variant: 'destructive',
            })
        } finally {
            setIsSubmitting(false)
        }
    }

    const handlePayInstallment = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!user?.id || !payingDebt || !selectedWalletId || !installmentAmount) return
        
        setIsSubmitting(true)
        try {
            const res = await fetch(`/api/debts/${payingDebt.id}/installment`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    amount: parseFloat(installmentAmount.replace(/\D/g, '')),
                    walletId: selectedWalletId
                }),
            })

            if (!res.ok) {
                const err = await res.json()
                throw new Error(err.error || 'Terjadi kesalahan saat memproses cicilan')
            }

            toast({ title: 'Berhasil', description: 'Cicilan berhasil dibayar' })
            setShowInstallmentForm(false)
            await fetchDebts()
        } catch (error: unknown) {
            toast({
                title: 'Error',
                description: error instanceof Error ? error.message : 'Gagal memproses cicilan',
                variant: 'destructive',
            })
        } finally {
            setIsSubmitting(false)
            setPayingDebt(null)
            setSelectedWalletId('')
            setInstallmentAmount('')
        }
    }

    const handlePay = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!payingDebt) return
        setIsSubmitting(true)

        try {
            const res = await fetch(`/api/debts/${payingDebt.id}/pay`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ walletId: selectedWalletId }),
            })
            if (!res.ok) throw new Error()
            toast({ title: 'Berhasil', description: 'Pelunasan berhasil diproses' })
            setShowPayForm(false)
            await fetchDebts()
        } catch {
            toast({ title: 'Error', description: 'Gagal memproses pelunasan', variant: 'destructive' })
        } finally {
            setIsSubmitting(false)
        }
    }

    const handleDelete = async (debt: Debt) => {
        if (!confirm(`Hapus utang "${debt.name}"? Aksi ini tidak dapat dibatalkan.`)) return
        try {
            const res = await fetch(`/api/debts/${debt.id}`, { method: 'DELETE' })
            if (!res.ok) throw new Error()
            toast({ title: 'Berhasil', description: 'Utang berhasil dihapus' })
            await fetchDebts()
        } catch {
            toast({ title: 'Error', description: 'Gagal menghapus utang', variant: 'destructive' })
        }
    }

    // Helper to format raw number input
    const formatNumber = (raw: string) => {
        const num = raw.replace(/\D/g, '')
        return num ? parseInt(num).toLocaleString('id-ID') : ''
    }

    const setFormField = (field: keyof typeof EMPTY_FORM, value: string) => {
        setForm(prev => ({ ...prev, [field]: value }))
    }

    const paidOffPercent = (debt: Debt) => {
        const paid = debt.totalAmount - debt.remainingAmount
        return Math.min(Math.round((paid / debt.totalAmount) * 100), 100)
    }

    const monthsToPayOff = (debt: Debt) => {
        if (debt.monthlyPayment <= 0) return null
        return Math.ceil(debt.remainingAmount / debt.monthlyPayment)
    }

    const currentSummary =
        activeTab === 'receivable'
            ? receivableSummary
            : activeTab === 'paylater'
                ? paylaterSummary
                : summary
    const totalPaidOff = currentSummary ? currentSummary.totalOriginalAmount - currentSummary.totalRemainingAmount : 0
    const filteredDebts = debts.filter((d) => {
        if (activeTab === 'receivable') return d.debtType === 'receivable'
        if (activeTab === 'paylater') return d.debtType === 'debt' && d.type === 'paylater'
        return d.debtType === 'debt' && d.type !== 'paylater'
    })
    const [thirtyDaysFromNow, setThirtyDaysFromNow] = useState<Date | null>(null)
    const [nowTs, setNowTs] = useState<number | null>(null)

    useEffect(() => {
        const timer = setTimeout(() => {
            const now = Date.now()
            setNowTs(now)
            setThirtyDaysFromNow(new Date(now + 30 * 24 * 60 * 60 * 1000))
        }, 0)
        return () => clearTimeout(timer)
    }, [])

    return (
        <div className="p-4 sm:p-6 space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Header */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Utang, PayLater &amp; Cicilan</h1>
                    <p className="text-muted-foreground mt-1">
                        Pantau dan kelola semua kewajiban finansial, PayLater, serta piutang Anda
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={handleRefresh}
                        disabled={isRefreshing || loading}
                        className="gap-2"
                    >
                        <RefreshCw className={cn('h-4 w-4', isRefreshing && 'animate-spin')} />
                        <span className="hidden sm:inline">Refresh</span>
                    </Button>
                    <Button onClick={openAddForm} className="gap-2 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 shadow-md">
                        <Plus className="h-4 w-4" />
                        {activeTab === 'paylater' ? 'Tambah PayLater' : activeTab === 'receivable' ? 'Tambah Piutang' : 'Tambah Utang'}
                    </Button>
                </div>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-border overflow-x-auto">
                <button 
                    onClick={() => setActiveTab('debt')} 
                    className={`flex items-center gap-2 px-5 py-3 font-medium text-sm transition-colors relative whitespace-nowrap ${activeTab === 'debt' ? 'text-red-600' : 'text-muted-foreground hover:text-foreground'}`}
                >
                    <ArrowUpFromLine className="w-4 h-4" />
                    Utang ({debts.filter(d => d.debtType === 'debt' && d.type !== 'paylater').length})
                    {activeTab === 'debt' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-red-600" />}
                </button>
                <button 
                    onClick={() => setActiveTab('paylater')} 
                    className={`flex items-center gap-2 px-5 py-3 font-medium text-sm transition-colors relative whitespace-nowrap ${activeTab === 'paylater' ? 'text-orange-600' : 'text-muted-foreground hover:text-foreground'}`}
                >
                    <Zap className="w-4 h-4" />
                    PayLater ({debts.filter(d => d.debtType === 'debt' && d.type === 'paylater').length})
                    {activeTab === 'paylater' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-orange-600" />}
                </button>
                <button 
                    onClick={() => setActiveTab('receivable')} 
                    className={`flex items-center gap-2 px-5 py-3 font-medium text-sm transition-colors relative whitespace-nowrap ${activeTab === 'receivable' ? 'text-emerald-600' : 'text-muted-foreground hover:text-foreground'}`}
                >
                    <ArrowDownToLine className="w-4 h-4" />
                    Piutang ({debts.filter(d => d.debtType === 'receivable').length})
                    {activeTab === 'receivable' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-600" />}
                </button>
            </div>

            {/* Summary Cards */}
            {currentSummary && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="bg-gradient-to-br from-red-500/10 to-background border-red-500/20">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium text-red-600 flex items-center gap-1.5">
                                <TrendingDown className="h-4 w-4" />
                                {activeTab === 'paylater' ? 'Sisa Tagihan PayLater' : activeTab === 'debt' ? 'Total Sisa Utang' : 'Total Sisa Piutang'}
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="text-xl sm:text-2xl font-bold text-red-600">{formatCurrency(currentSummary.totalRemainingAmount)}</div>
                            <p className="text-xs text-muted-foreground mt-1">Dari {formatCurrency(currentSummary.totalOriginalAmount)} total</p>
                        </CardContent>
                    </Card>
                    <Card className="bg-gradient-to-br from-orange-500/10 to-background border-orange-500/20">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium text-orange-600 flex items-center gap-1.5">
                                <Calendar className="h-4 w-4" /> {activeTab === 'paylater' ? 'Tagihan Bulan Ini' : 'Cicilan/Bulan'}
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="text-xl sm:text-2xl font-bold text-orange-600">{formatCurrency(currentSummary.totalMonthlyPayment)}</div>
                            <p className="text-xs text-muted-foreground mt-1">Total kewajiban bulanan</p>
                        </CardContent>
                    </Card>
                    {activeTab === 'paylater' && paylaterSummary ? (
                        <Card className="bg-gradient-to-br from-amber-500/10 to-background border-amber-500/20">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium text-amber-600 flex items-center gap-1.5">
                                    <ShieldAlert className="h-4 w-4" /> Utilisasi Limit
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-xl sm:text-2xl font-bold text-amber-600">
                                    {paylaterSummary.totalCreditLimit > 0 ? `${paylaterSummary.utilizationPct.toFixed(0)}%` : '-'}
                                </div>
                                <p className="text-xs text-muted-foreground mt-1">
                                    {paylaterSummary.totalCreditLimit > 0
                                        ? `Limit ${formatCurrency(paylaterSummary.totalCreditLimit)}`
                                        : 'Isi limit saat tambah PayLater'}
                                </p>
                            </CardContent>
                        </Card>
                    ) : (
                        <Card className="bg-gradient-to-br from-green-500/10 to-background border-green-500/20">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium text-green-600 flex items-center gap-1.5">
                                    <Percent className="h-4 w-4" /> Sudah Terlunasi
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-xl sm:text-2xl font-bold text-green-600">{formatCurrency(totalPaidOff)}</div>
                                <p className="text-xs text-muted-foreground mt-1">{activeTab === 'debt' ? 'Dari seluruh utang' : 'Dari seluruh piutang'}</p>
                            </CardContent>
                        </Card>
                    )}
                    <Card className="bg-gradient-to-br from-blue-500/10 to-background border-blue-500/20">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium text-blue-600 flex items-center gap-1.5">
                                <CreditCard className="h-4 w-4" /> {activeTab === 'paylater' ? 'Tagihan PayLater' : activeTab === 'debt' ? 'Jumlah Utang' : 'Jumlah Piutang'}
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="text-xl sm:text-2xl font-bold text-blue-600">{currentSummary.count} <span className="text-sm font-normal text-muted-foreground">item</span></div>
                            <p className="text-xs text-muted-foreground mt-1">
                                {activeTab === 'paylater' && paylaterSummary
                                    ? `${paylaterSummary.activeCount} transaksi belum lunas`
                                    : activeTab === 'debt'
                                        ? 'Kewajiban aktif'
                                        : 'Tagihan aktif'}
                            </p>
                        </CardContent>
                    </Card>
                </div>
            )}

            {/* Debt List */}
            {loading ? (
                <div className="grid gap-4 md:grid-cols-2">
                    {[1, 2, 3, 4].map(i => (
                        <Card key={i} className="animate-pulse">
                            <CardContent className="h-40 bg-muted/30 rounded-xl" />
                        </Card>
                    ))}
                </div>
            ) : filteredDebts.length === 0 ? (
                <Card className="border-dashed border-2">
                    <CardContent className="flex flex-col items-center justify-center py-20 text-center">
                        <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mb-5">
                            {activeTab === 'paylater' ? <Zap className="h-10 w-10 text-orange-500" /> : <CreditCard className="h-10 w-10 text-red-400" />}
                        </div>
                        <h3 className="text-xl font-semibold mb-2">
                            Tidak ada {activeTab === 'paylater' ? 'tagihan PayLater' : activeTab === 'debt' ? 'utang' : 'piutang'} tercatat
                        </h3>
                        <p className="text-muted-foreground max-w-sm mb-6">
                            {activeTab === 'paylater'
                                ? 'Catat transaksi SPayLater, GoPay Later, Kredivo, atau Akulaku dengan skema pembayaran fleksibel (BNPL, cicilan, bayar minimum, atau konversi tenor).'
                                : activeTab === 'debt'
                                    ? 'Catat utang dan cicilan Anda agar Financial Health Score akurat dan terpantau dengan baik.'
                                    : 'Catat piutang Anda untuk memantau uang yang dipinjamkan ke pihak lain.'}
                        </p>
                        <Button onClick={openAddForm} className="gap-2">
                            <Plus className="h-4 w-4" /> Tambah {activeTab === 'paylater' ? 'PayLater' : activeTab === 'debt' ? 'Utang' : 'Piutang'} Pertama
                        </Button>
                    </CardContent>
                </Card>
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {filteredDebts.map((debt, index) => {
                        const isPayLater = debt.type === 'paylater'
                        const typeInfo = isPayLater
                            ? { value: 'paylater', label: debt.provider || 'PayLater', icon: Zap, color: 'text-orange-600', bg: 'bg-orange-100' }
                            : activeTab === 'debt'
                                ? getDebtTypeInfo(debt.type)
                                : getReceivableTypeInfo(debt.type)
                        const TypeIcon = typeInfo.icon
                        const paidPct = paidOffPercent(debt)
                        const months = monthsToPayOff(debt)
                        const isAlmostDue = debt.dueDate && thirtyDaysFromNow &&
                            new Date(debt.dueDate) < thirtyDaysFromNow
                        const isOverdue = Boolean(debt.dueDate && debt.remainingAmount > 0 && nowTs !== null && new Date(debt.dueDate).getTime() < nowTs)
                        const estimatedLateFee = isOverdue && debt.lateFeeRate
                            ? Math.round(debt.remainingAmount * (debt.lateFeeRate / 100))
                            : 0

                        return (
                            <Card
                                key={debt.id}
                                className={cn(
                                    'overflow-hidden hover:shadow-lg transition-all duration-300 group',
                                    isPayLater && debt.remainingAmount > 0 && 'border-orange-200/80 dark:border-orange-900/50'
                                )}
                                style={{
                                    animation: `slideUp 0.4s ease-out ${index * 80}ms both`,
                                }}
                            >
                                <CardContent className="p-0">
                                    {/* Header strip */}
                                    <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-700">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className={cn('w-11 h-11 rounded-xl flex items-center justify-center shrink-0', typeInfo.bg)}>
                                                <TypeIcon className={cn('h-5 w-5', typeInfo.color)} />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <h3 className="font-semibold text-base leading-tight truncate">{debt.name}</h3>
                                                    {isPayLater && (
                                                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">
                                                            {debt.paymentScheme === 'bayar_nanti'
                                                                ? 'BNPL 1x'
                                                                : debt.paymentScheme === 'fleksibel'
                                                                    ? 'Fleksibel'
                                                                    : `Cicilan ${debt.paidInstallments || 0}/${debt.tenorMonths || 1} bln`}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-xs text-muted-foreground mt-0.5">{typeInfo.label}</p>
                                            </div>
                                        </div>
                                        <div className="flex gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity shrink-0">
                                            {!isPayLater && (
                                                <>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 hover:bg-blue-100 text-blue-600"
                                                        onClick={() => { 
                                                            setPayingDebt(debt); 
                                                            setSelectedWalletId(''); 
                                                            setInstallmentAmount(debt.monthlyPayment.toString());
                                                            setShowInstallmentForm(true); 
                                                        }}
                                                        title="Bayar Cicilan"
                                                    >
                                                        <Coins className="h-4 w-4" />
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 hover:bg-green-100 text-green-600"
                                                        onClick={() => { setPayingDebt(debt); setSelectedWalletId(''); setShowPayForm(true); }}
                                                        title="Tandai Lunas"
                                                    >
                                                        <CheckCircle className="h-4 w-4" />
                                                    </Button>
                                                </>
                                            )}
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-8 w-8 hover:bg-primary/10"
                                                onClick={() => openEditForm(debt)}
                                            >
                                                <Edit className="h-4 w-4" />
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-8 w-8 hover:bg-red-100 text-red-500"
                                                onClick={() => handleDelete(debt)}
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </div>

                                    {/* Progress */}
                                    <div className="px-5 pt-4 pb-2 space-y-2">
                                        <div className="flex justify-between text-xs">
                                            <span className="text-muted-foreground">Progress Pelunasan</span>
                                            <span className={cn('font-bold', paidPct >= 75 ? 'text-green-600' : paidPct >= 50 ? 'text-blue-600' : 'text-orange-600')}>
                                                {paidPct}%
                                            </span>
                                        </div>
                                        <Progress
                                            value={paidPct}
                                            className="h-2.5"
                                            indicatorClassName={cn(
                                                'transition-all duration-700',
                                                paidPct >= 75 ? 'bg-gradient-to-r from-green-400 to-emerald-500' :
                                                paidPct >= 50 ? 'bg-gradient-to-r from-blue-400 to-indigo-500' :
                                                'bg-gradient-to-r from-orange-400 to-red-500'
                                            )}
                                        />
                                        {isPayLater && debt.creditLimit && debt.creditLimit > 0 && (
                                            <p className="text-[11px] text-muted-foreground">
                                                Terpakai dari limit: <strong>{Math.min(100, Math.round((debt.remainingAmount / debt.creditLimit) * 100))}%</strong> (Limit {formatCurrency(debt.creditLimit)})
                                            </p>
                                        )}
                                    </div>

                                    {/* Amounts */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-5 py-3 bg-muted/30">
                                        <div>
                                            <p className="text-xs text-muted-foreground">{isPayLater ? 'Sisa Tagihan' : activeTab === "debt" ? "Sisa Utang" : "Sisa Piutang"}</p>
                                            <p className="font-bold text-red-600">{formatCurrency(debt.remainingAmount)}</p>
                                        </div>
                                        <div>
                                            <p className="text-xs text-muted-foreground">{isPayLater ? 'Tagihan / Bln' : 'Cicilan/Bulan'}</p>
                                            <p className="font-bold">{formatCurrency(debt.monthlyPayment)}</p>
                                        </div>
                                    </div>

                                    {isOverdue && estimatedLateFee > 0 && (
                                        <div className="px-5 py-2 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-1.5 border-t border-rose-200/60">
                                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                            <span>Melewati jatuh tempo — estimasi denda keterlambatan ~{formatCurrency(estimatedLateFee)} ({debt.lateFeeRate}%/bln)</span>
                                        </div>
                                    )}

                                    {/* PayLater Flexible Payment Action */}
                                    {isPayLater && debt.remainingAmount > 0 && (
                                        <div className="px-5 py-3 border-t border-gray-100 dark:border-gray-700 bg-orange-50/40 dark:bg-orange-950/10">
                                            <Button
                                                size="sm"
                                                className="w-full gap-2 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white"
                                                onClick={() => openPaylaterModal(debt)}
                                            >
                                                <Layers className="h-4 w-4" /> Bayar / Kelola PayLater (Fleksibel)
                                            </Button>
                                        </div>
                                    )}

                                    {/* Footer */}
                                    <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100 dark:border-gray-700">
                                        <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                                            {debt.interestRate !== null && debt.interestRate !== undefined && debt.interestRate > 0 && (
                                                <span className="flex items-center gap-1">
                                                    <Percent className="h-3 w-3" />
                                                    {debt.interestRate}% / {isPayLater ? 'bln' : 'tahun'}
                                                </span>
                                            )}
                                            {months && debt.remainingAmount > 0 && (
                                                <span className="flex items-center gap-1">
                                                    <Calendar className="h-3 w-3" />
                                                    ~{months} bulan lagi
                                                </span>
                                            )}
                                            {debt.dueDate && (
                                                <span className="text-[11px]">
                                                    Tempo: {new Date(debt.dueDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                                                </span>
                                            )}
                                        </div>
                                        {isAlmostDue && debt.remainingAmount > 0 && (
                                            <span className="flex items-center gap-1 text-xs text-red-600 font-medium bg-red-50 px-2 py-1 rounded-full shrink-0">
                                                <AlertTriangle className="h-3 w-3" />
                                                {isOverdue ? 'Terlambat' : 'Segera Tempo'}
                                            </span>
                                        )}
                                    </div>
                                </CardContent>
                            </Card>
                        )
                    })}
                </div>
            )}

            {/* Animation keyframes */}
            <style jsx global>{`
                @keyframes slideUp {
                    from { opacity: 0; transform: translateY(16px); }
                    to { opacity: 1; transform: translateY(0); }
                }
            `}</style>

            {/* Add/Edit Dialog */}
            <Dialog open={showForm} onOpenChange={(open) => { setShowForm(open); if (!open) setEditingDebt(null) }}>
                <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>
                            {editingDebt
                                ? (activeTab === 'paylater' ? 'Edit Tagihan PayLater' : activeTab === 'debt' ? 'Edit Data Utang' : 'Edit Data Piutang')
                                : (activeTab === 'paylater' ? 'Tambah Transaksi PayLater' : activeTab === 'debt' ? 'Tambah Utang Baru' : 'Tambah Piutang Baru')}
                        </DialogTitle>
                        <DialogDescription>
                            {activeTab === 'paylater'
                                ? 'Catat pembelian/tagihan PayLater dengan skema BNPL, cicilan tetap, atau fleksibel.'
                                : editingDebt
                                    ? (activeTab === 'debt' ? 'Perbarui informasi utang Anda' : 'Perbarui informasi piutang Anda')
                                    : (activeTab === 'debt' ? 'Catat kewajiban finansial untuk memantau kesehatan keuangan' : 'Catat uang yang Anda pinjamkan ke pihak lain')}
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleSubmit} className="space-y-4 mt-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="col-span-2 space-y-1.5">
                                <Label>
                                    {activeTab === 'paylater'
                                        ? 'Nama Transaksi / Barang PayLater'
                                        : activeTab === 'debt'
                                            ? 'Nama Utang/Kredit'
                                            : 'Nama Peminjam / Tujuan Piutang'}
                                </Label>
                                <Input
                                    required
                                    value={form.name}
                                    onChange={e => setFormField('name', e.target.value)}
                                    placeholder={
                                        activeTab === 'paylater'
                                            ? 'Contoh: Belanja Tokopedia, Tiket Pesawat, HP Baru'
                                            : activeTab === 'debt'
                                                ? 'Contoh: KPR Rumah Cilandak, Kartu Kredit BCA'
                                                : 'Contoh: Budi, Kasbon Karyawan'
                                    }
                                />
                            </div>

                            {activeTab === 'paylater' ? (
                                <>
                                    <div className="space-y-1.5">
                                        <Label>Penyedia PayLater</Label>
                                        <Select value={form.provider} onValueChange={v => setFormField('provider', v)}>
                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                {PAYLATER_PROVIDERS.map(p => (
                                                    <SelectItem key={p} value={p}>{p}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Skema Pembayaran</Label>
                                        <Select value={form.paymentScheme} onValueChange={v => setFormField('paymentScheme', v)}>
                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                {PAYLATER_SCHEMES.map(s => (
                                                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Pokok Transaksi (Rp)</Label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-2.5 text-muted-foreground font-medium text-sm">Rp</span>
                                            <Input
                                                required
                                                className="pl-9"
                                                value={formatNumber(form.totalAmount)}
                                                onChange={e => setFormField('totalAmount', e.target.value.replace(/\D/g, ''))}
                                                placeholder="0"
                                            />
                                        </div>
                                    </div>
                                    {form.paymentScheme !== 'bayar_nanti' && (
                                        <div className="space-y-1.5">
                                            <Label>Tenor (Bulan)</Label>
                                            <Select value={form.tenorMonths} onValueChange={v => setFormField('tenorMonths', v)}>
                                                <SelectTrigger><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    {['1', '3', '6', '9', '12', '18', '24'].map(m => (
                                                        <SelectItem key={m} value={m}>{m} Bulan</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    )}
                                    <div className="space-y-1.5">
                                        <Label>Bunga per Bulan (%)</Label>
                                        <div className="relative">
                                            <Input
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                value={form.interestRate}
                                                onChange={e => setFormField('interestRate', e.target.value)}
                                                placeholder="Contoh: 2.95"
                                            />
                                            <span className="absolute right-3 top-2.5 text-muted-foreground text-sm">%</span>
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Biaya Admin / Penanganan (Rp)</Label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-2.5 text-muted-foreground font-medium text-sm">Rp</span>
                                            <Input
                                                className="pl-9"
                                                value={formatNumber(form.adminFee)}
                                                onChange={e => setFormField('adminFee', e.target.value.replace(/\D/g, ''))}
                                                placeholder="0"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Tanggal Tagihan / Tempo (1-31)</Label>
                                        <Input
                                            type="number"
                                            min={1}
                                            max={31}
                                            value={form.billingDay}
                                            onChange={e => setFormField('billingDay', e.target.value)}
                                            placeholder="25"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Limit PayLater (Opsional, Rp)</Label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-2.5 text-muted-foreground font-medium text-sm">Rp</span>
                                            <Input
                                                className="pl-9"
                                                value={formatNumber(form.creditLimit)}
                                                onChange={e => setFormField('creditLimit', e.target.value.replace(/\D/g, ''))}
                                                placeholder="Contoh: 10.000.000"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Bayar Minimum (%)</Label>
                                        <Input
                                            type="number"
                                            min="1"
                                            max="100"
                                            value={form.minPaymentPercent}
                                            onChange={e => setFormField('minPaymentPercent', e.target.value)}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Denda Terlambat (%/bln)</Label>
                                        <Input
                                            type="number"
                                            min="0"
                                            step="0.1"
                                            value={form.lateFeeRate}
                                            onChange={e => setFormField('lateFeeRate', e.target.value)}
                                        />
                                    </div>
                                    {(() => {
                                        const principal = parseInt(form.totalAmount.replace(/\D/g, '') || '0', 10)
                                        const tenor = form.paymentScheme === 'bayar_nanti' ? 1 : Math.max(1, parseInt(form.tenorMonths || '1', 10))
                                        const rate = parseFloat(form.interestRate || '0') || 0
                                        const admin = parseInt(form.adminFee.replace(/\D/g, '') || '0', 10)
                                        const estTotal = Math.round(principal + principal * (rate / 100) * tenor + admin)
                                        const estMonthly = Math.ceil(estTotal / tenor)
                                        if (principal <= 0) return null
                                        return (
                                            <div className="col-span-2 p-3 rounded-lg bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 text-xs flex flex-wrap justify-between gap-2">
                                                <span>Estimasi Total Tagihan: <strong>{formatCurrency(estTotal)}</strong></span>
                                                <span>Estimasi Cicilan/Bln: <strong className="text-orange-700 dark:text-orange-300">{formatCurrency(estMonthly)}</strong> ({tenor}x)</span>
                                            </div>
                                        )
                                    })()}
                                </>
                            ) : (
                                <>
                                    <div className="col-span-2 space-y-1.5">
                                        <Label>{activeTab === 'debt' ? 'Jenis Utang' : 'Jenis Piutang'}</Label>
                                        <Select value={form.type} onValueChange={v => setFormField('type', v)}>
                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                {(activeTab === 'debt' ? DEBT_TYPES : RECEIVABLE_TYPES).map(t => (
                                                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>{activeTab === 'debt' ? 'Total Utang Awal (Rp)' : 'Total Pinjaman (Rp)'}</Label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-2.5 text-muted-foreground font-medium text-sm">Rp</span>
                                            <Input
                                                required
                                                className="pl-9"
                                                value={formatNumber(form.totalAmount)}
                                                onChange={e => setFormField('totalAmount', e.target.value.replace(/\D/g, ''))}
                                                placeholder="0"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>{activeTab === 'debt' ? 'Sisa Utang Saat Ini (Rp)' : 'Sisa Piutang Saat Ini (Rp)'}</Label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-2.5 text-muted-foreground font-medium text-sm">Rp</span>
                                            <Input
                                                required
                                                className="pl-9"
                                                value={formatNumber(form.remainingAmount)}
                                                onChange={e => setFormField('remainingAmount', e.target.value.replace(/\D/g, ''))}
                                                placeholder="0"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>{activeTab === 'debt' ? 'Cicilan per Bulan (Rp)' : 'Ekspektasi Cicilan Masuk (Rp)'}</Label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-2.5 text-muted-foreground font-medium text-sm">Rp</span>
                                            <Input
                                                required
                                                className="pl-9"
                                                value={formatNumber(form.monthlyPayment)}
                                                onChange={e => setFormField('monthlyPayment', e.target.value.replace(/\D/g, ''))}
                                                placeholder="0"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Bunga per Tahun (%) <span className="text-muted-foreground font-normal">– Opsional</span></Label>
                                        <div className="relative">
                                            <Input
                                                type="number"
                                                min="0"
                                                step="0.1"
                                                value={form.interestRate}
                                                onChange={e => setFormField('interestRate', e.target.value)}
                                                placeholder="Contoh: 12.5"
                                            />
                                            <span className="absolute right-3 top-2.5 text-muted-foreground text-sm">%</span>
                                        </div>
                                    </div>
                                    <div className="col-span-2 space-y-1.5">
                                        <Label>Tanggal Jatuh Tempo <span className="text-muted-foreground font-normal">– Opsional</span></Label>
                                        <Input
                                            type="date"
                                            value={form.dueDate}
                                            onChange={e => setFormField('dueDate', e.target.value)}
                                        />
                                    </div>
                                </>
                            )}

                            {!editingDebt && (
                                <div className="col-span-2 space-y-1.5 mt-1">
                                    <Label>
                                        {activeTab === 'paylater'
                                            ? 'Masuk ke Dompet jika Tarik Tunai (Opsional)'
                                            : activeTab === 'debt'
                                                ? 'Tujuan Dana (Opsional)'
                                                : 'Sumber Dana (Opsional)'}
                                    </Label>
                                    <Select value={form.walletId || 'none'} onValueChange={v => setFormField('walletId', v === 'none' ? '' : v)}>
                                        <SelectTrigger>
                                            <SelectValue placeholder="Pilih dompet..." />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="none">Tidak perlu mengubah saldo dompet</SelectItem>
                                            {(wallets || []).map(w => (
                                                <SelectItem key={w.id} value={w.id}>
                                                    {w.name}{w.balance !== undefined ? ` (${formatCurrency(w.balance)})` : ''}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <p className="text-xs text-muted-foreground">
                                        {activeTab === 'paylater'
                                            ? 'Untuk belanja barang, biarkan kosong. Pilih dompet hanya jika mencairkan limit tunai ke dompet.'
                                            : 'Jika dipilih, saldo dompet akan otomatis disesuaikan.'}
                                    </p>
                                </div>
                            )}
                        </div>
                        <DialogFooter className="pt-2">
                            <Button type="button" variant="ghost" onClick={() => setShowForm(false)}>Batal</Button>
                            <Button
                                type="submit"
                                disabled={isSubmitting}
                                className="bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700"
                            >
                                {isSubmitting
                                    ? 'Menyimpan...'
                                    : editingDebt
                                        ? 'Simpan Perubahan'
                                        : activeTab === 'paylater'
                                            ? 'Simpan PayLater'
                                            : activeTab === 'debt'
                                                ? 'Tambah Utang'
                                                : 'Tambah Piutang'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

                        {/* Installment Dialog */}
            <Dialog open={showInstallmentForm} onOpenChange={setShowInstallmentForm}>
                <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                        <DialogTitle>{activeTab === 'debt' ? 'Bayar Cicilan Utang' : 'Terima Cicilan Piutang'}</DialogTitle>
                        <DialogDescription>
                            Masukkan nominal cicilan untuk <strong>{payingDebt?.name}</strong>.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handlePayInstallment} className="space-y-4">
                        <div className="space-y-2">
                            <Label>Nominal Cicilan (Rp)</Label>
                            <div className="relative">
                                <span className="absolute left-3 top-2.5 text-muted-foreground font-medium text-sm">Rp</span>
                                <Input
                                    required
                                    className="pl-9"
                                    value={installmentAmount ? parseInt(installmentAmount.toString().replace(/\D/g, '') || '0').toLocaleString('id-ID') : ''}
                                    onChange={e => setInstallmentAmount(e.target.value.replace(/\D/g, ''))}
                                    placeholder="0"
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label>{activeTab === 'debt' ? 'Sumber Dana' : 'Tujuan Dana'}</Label>
                            <Select required value={selectedWalletId} onValueChange={setSelectedWalletId}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Pilih dompet" />
                                </SelectTrigger>
                                <SelectContent>
                                    {(wallets || []).map(w => (
                                        <SelectItem key={w.id} value={w.id}>
                                            {w.name}{w.balance !== undefined ? ` (${formatCurrency(w.balance)})` : ''}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground mt-1">
                                Sisa tagihan saat ini: Rp {payingDebt?.remainingAmount?.toLocaleString('id-ID')}
                            </p>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setShowInstallmentForm(false)}>Batal</Button>
                            <Button type="submit" disabled={isSubmitting || !selectedWalletId || !installmentAmount}>
                                {isSubmitting ? 'Memproses...' : 'Selesai'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Pay Dialog (Lunas) */}
            <Dialog open={showPayForm} onOpenChange={setShowPayForm}>
                <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                        <DialogTitle>Tandai Lunas</DialogTitle>
                        <DialogDescription>
                            Pilih dompet tujuan pengembalian dana untuk <strong>{payingDebt?.name}</strong>.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handlePay} className="space-y-4">
                        <div className="space-y-2">
                            <Label>Pilih Dompet</Label>
                            <Select required value={selectedWalletId} onValueChange={setSelectedWalletId}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Pilih dompet" />
                                </SelectTrigger>
                                <SelectContent>
                                    {(wallets || []).map(w => (
                                        <SelectItem key={w.id} value={w.id}>
                                            {w.name}{w.balance !== undefined ? ` (${formatCurrency(w.balance)})` : ''}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setShowPayForm(false)}>Batal</Button>
                            <Button type="submit" disabled={isSubmitting || !selectedWalletId}>
                                {isSubmitting ? 'Memproses...' : 'Selesai'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Flexible PayLater Payment & Conversion Modal */}
            <Dialog open={!!paylaterTarget} onOpenChange={(open) => { if (!open) setPaylaterTarget(null) }}>
                <DialogContent className="sm:max-w-[540px] max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Zap className="h-5 w-5 text-orange-500" />
                            Kelola &amp; Bayar PayLater: {paylaterTarget?.name}
                        </DialogTitle>
                        <DialogDescription>
                            {paylaterTarget?.provider || 'PayLater'} · Sisa Tagihan:{' '}
                            <strong className="text-foreground">
                                {paylaterTarget ? formatCurrency(paylaterTarget.remainingAmount) : 'Rp 0'}
                            </strong>
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handlePaylaterSubmit} className="space-y-4 mt-2">
                        {/* 5 Mode Selector Pills */}
                        <div className="space-y-1.5">
                            <Label className="text-xs text-muted-foreground">Pilih Prosedur Pembayaran PayLater</Label>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {[
                                    { id: 'installment', label: 'Tagihan Bln Ini' },
                                    { id: 'minimum', label: 'Bayar Minimum' },
                                    { id: 'partial', label: 'Nominal Bebas' },
                                    { id: 'full', label: 'Lunasi Semua' },
                                    { id: 'convert_installment', label: 'Ubah ke Cicilan' },
                                ].map((m) => (
                                    <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => handlePaylaterModeChange(m.id as typeof paylaterMode)}
                                        className={cn(
                                            'px-3 py-2 rounded-lg text-xs font-medium border text-left transition-all',
                                            paylaterMode === m.id
                                                ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300 shadow-sm'
                                                : 'border-border hover:bg-muted/50 text-muted-foreground'
                                        )}
                                    >
                                        {m.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {paylaterMode === 'convert_installment' ? (
                            <div className="space-y-3 p-3.5 rounded-xl border bg-muted/20">
                                <p className="text-xs text-muted-foreground">
                                    Konversi sisa tagihan ({paylaterTarget ? formatCurrency(paylaterTarget.remainingAmount) : 'Rp0'}) menjadi cicilan bulanan baru tanpa memotong saldo dompet sekarang.
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="space-y-1">
                                        <Label className="text-xs">Tenor Baru</Label>
                                        <Select value={convertTenor} onValueChange={setConvertTenor}>
                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                {['3', '6', '9', '12', '18', '24'].map(t => (
                                                    <SelectItem key={t} value={t}>{t} Bulan</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs">Bunga (%/bln)</Label>
                                        <Input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            value={convertInterest}
                                            onChange={e => setConvertInterest(e.target.value)}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs">Biaya Konversi (Rp)</Label>
                                        <Input
                                            value={formatNumber(convertFee)}
                                            onChange={e => setConvertFee(e.target.value.replace(/\D/g, ''))}
                                            placeholder="0"
                                        />
                                    </div>
                                </div>
                                {paylaterTarget && (() => {
                                    const t = Math.max(2, parseInt(convertTenor || '6', 10))
                                    const r = Math.max(0, parseFloat(convertInterest || '0'))
                                    const f = parseInt(convertFee.replace(/\D/g, '') || '0', 10)
                                    const newTotal = Math.round(paylaterTarget.remainingAmount + paylaterTarget.remainingAmount * (r / 100) * t + f)
                                    const newMonthly = Math.ceil(newTotal / t)
                                    return (
                                        <div className="p-2.5 rounded-lg bg-orange-50 dark:bg-orange-950/40 text-xs flex justify-between">
                                            <span>Total Cicilan Baru: <strong>{formatCurrency(newTotal)}</strong></span>
                                            <span>Per Bulan: <strong className="text-orange-700">{formatCurrency(newMonthly)}</strong></span>
                                        </div>
                                    )
                                })()}
                            </div>
                        ) : (
                            <div className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label>Sumber Dana (Dompet)</Label>
                                    <Select required value={paylaterWalletId} onValueChange={setPaylaterWalletId}>
                                        <SelectTrigger><SelectValue placeholder="Pilih dompet pembayaran" /></SelectTrigger>
                                        <SelectContent>
                                            {(wallets || []).map(w => (
                                                <SelectItem key={w.id} value={w.id}>
                                                    {w.name}{w.balance !== undefined ? ` (Saldo: ${formatCurrency(w.balance)})` : ''}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Nominal Pokok Dibayar (Rp)</Label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-2.5 text-muted-foreground text-sm">Rp</span>
                                            <Input
                                                required
                                                readOnly={paylaterMode === 'full'}
                                                className="pl-9"
                                                value={formatNumber(paylaterAmount)}
                                                onChange={e => setPaylaterAmount(e.target.value.replace(/\D/g, ''))}
                                                placeholder="0"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Denda / Biaya Admin (Opsional)</Label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-2.5 text-muted-foreground text-sm">Rp</span>
                                            <Input
                                                className="pl-9"
                                                value={formatNumber(paylaterFee)}
                                                onChange={e => setPaylaterFee(e.target.value.replace(/\D/g, ''))}
                                                placeholder="0"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {paylaterMode === 'full' && (
                                    <div className="space-y-1.5">
                                        <Label>Diskon Pelunasan Dipercepat / Cashback (Opsional, Rp)</Label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-2.5 text-muted-foreground text-sm">Rp</span>
                                            <Input
                                                className="pl-9"
                                                value={formatNumber(paylaterDiscount)}
                                                onChange={e => setPaylaterDiscount(e.target.value.replace(/\D/g, ''))}
                                                placeholder="0"
                                            />
                                        </div>
                                    </div>
                                )}

                                <div className="p-3 rounded-lg bg-muted/40 border text-xs flex justify-between items-center">
                                    <span>Total Dana Terpotong dari Dompet:</span>
                                    <strong className="text-sm text-orange-600">
                                        {formatCurrency(
                                            Math.max(
                                                0,
                                                parseInt(paylaterAmount.replace(/\D/g, '') || '0', 10) -
                                                    (paylaterMode === 'full' ? parseInt(paylaterDiscount.replace(/\D/g, '') || '0', 10) : 0)
                                            ) + parseInt(paylaterFee.replace(/\D/g, '') || '0', 10)
                                        )}
                                    </strong>
                                </div>
                            </div>
                        )}

                        <DialogFooter>
                            <Button type="button" variant="ghost" onClick={() => setPaylaterTarget(null)}>Batal</Button>
                            <Button
                                type="submit"
                                disabled={isProcessingPaylater || (paylaterMode !== 'convert_installment' && !paylaterWalletId)}
                                className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white"
                            >
                                {isProcessingPaylater
                                    ? 'Memproses...'
                                    : paylaterMode === 'convert_installment'
                                        ? 'Konversi Cicilan'
                                        : 'Konfirmasi Pembayaran'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    )
}
