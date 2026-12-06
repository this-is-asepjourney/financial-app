import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { creditSalaryForWallet, getMonthKey } from '@/lib/salary-service'

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user?.id) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }
        const userId = session.user.id
        const { id } = await params

        const body = await request.json().catch(() => ({}))
        const customAmount = body.amount !== undefined ? Number(body.amount) : undefined
        const customDate = body.date ? new Date(body.date) : new Date()
        const customDescription = typeof body.description === 'string' ? body.description : undefined
        const force = Boolean(body.force)

        if (customAmount !== undefined && (Number.isNaN(customAmount) || customAmount <= 0)) {
            return NextResponse.json(
                { error: 'Nominal gaji harus lebih besar dari 0' },
                { status: 400 }
            )
        }

        if (Number.isNaN(customDate.getTime())) {
            return NextResponse.json(
                { error: 'Tanggal transaksi tidak valid' },
                { status: 400 }
            )
        }

        const monthKey = getMonthKey(customDate)
        const result = await creditSalaryForWallet(id, userId, {
            monthKey,
            force,
            customAmount,
            customDate,
            customDescription,
        })

        if (!result.credited) {
            if (result.reason === 'not_found') {
                return NextResponse.json({ error: 'Dompet tidak ditemukan' }, { status: 404 })
            }
            if (result.reason === 'invalid_amount') {
                return NextResponse.json(
                    { error: 'Nominal gaji belum diatur atau tidak valid' },
                    { status: 400 }
                )
            }
            if (result.reason === 'already_credited') {
                return NextResponse.json(
                    {
                        error: 'Gajian untuk bulan ini sudah pernah dicatat di dompet ini',
                        alreadyCredited: true,
                    },
                    { status: 409 }
                )
            }
        }

        return NextResponse.json({ success: true, ...result }, { status: 201 })
    } catch (error) {
        console.error('Error crediting salary:', error)
        return NextResponse.json(
            { error: 'Gagal mencatat pemasukan gajian' },
            { status: 500 }
        )
    }
}
