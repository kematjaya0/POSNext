<template>
	<div class="flex flex-col gap-4 text-[#36414C]" data-test="riwayat-detail">
		<div class="flex items-start justify-between gap-2">
			<div class="min-w-0">
				<h2 id="riwayat-judul" class="text-lg font-bold">{{ rentang }}</h2>
				<p class="text-xs text-[#5F6B78]">{{ periode.name }}</p>
			</div>
			<span class="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="status.chip">
				{{ status.label }}
			</span>
		</div>

		<p class="rounded-2xl px-4 py-3 text-sm" :class="status.kotak" data-test="riwayat-langkah">
			{{ langkah }}
		</p>

		<!-- Summary of the period -->
		<dl class="divide-y divide-[#ECEEF1] rounded-2xl border border-[#ECEEF1] text-sm" data-test="riwayat-ringkasan">
			<div v-for="baris in ringkasan" :key="baris.label" class="flex justify-between gap-3 px-4 py-2.5">
				<dt class="text-[#5F6B78]">{{ baris.label }}</dt>
				<dd class="font-semibold tabular-nums" :class="baris.kelas">{{ baris.nilai }}</dd>
			</div>
		</dl>

		<p v-if="periode.catatan_finance" class="rounded-2xl bg-[#F5F6F8] px-4 py-3 text-sm">
			<span class="text-[#5F6B78]">{{ __("Catatan accounting") }}:</span> {{ periode.catatan_finance }}
		</p>

		<section class="flex flex-col gap-2">
			<h3 class="px-1 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">
				{{ __("Pengeluaran") }}
			</h3>
			<div v-if="memuat" class="flex flex-col gap-2" aria-hidden="true">
				<SkeletonBlock v-for="n in 2" :key="n" height="56px" radius="12px" />
			</div>
			<p v-else-if="error" class="whitespace-pre-wrap rounded-xl bg-[#FBE4E0] px-3 py-2.5 text-sm text-[#8F2C1A]" role="alert">
				{{ error }}
			</p>
			<p v-else-if="!rows.length" class="py-4 text-center text-sm text-[#5F6B78]">
				{{ __("Tidak ada pengeluaran di periode ini.") }}
			</p>
			<div v-else class="divide-y divide-[#ECEEF1] overflow-hidden rounded-2xl border border-[#ECEEF1]">
				<div v-for="row in rows" :key="row.name" class="flex items-center gap-3 px-4 py-3" data-test="riwayat-baris">
					<span class="min-w-0 flex-1">
						<span class="block truncate text-[15px] font-semibold">{{ row.jenis }}</span>
						<span class="block truncate text-xs text-[#5F6B78]">{{ tanggal(row.posting_date) }} · {{ row.penerima }}</span>
						<span v-if="row.catatan_validasi" class="block text-xs text-[#7A5200]">{{ row.catatan_validasi }}</span>
					</span>
					<span class="flex shrink-0 flex-col items-end gap-1">
						<span class="text-[15px] font-semibold tabular-nums">Rp {{ formatNumber(row.total) }}</span>
						<span class="rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="chipValidasi(row.status_validasi)">
							{{ labelValidasi(row.status_validasi) }}
						</span>
					</span>
				</div>
			</div>
		</section>
	</div>
</template>

<script setup>
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import { formatNumber, messageOf } from "@/composables/useKasKecil"
import { computed, onMounted, ref } from "vue"

// One closed period: what happened, what comes next, and its expenses.
const props = defineProps({
	periode: { type: Object, required: true },
	muat: { type: Function, required: true },
	tanggal: { type: Function, required: true },
	labelValidasi: { type: Function, required: true },
	chipValidasi: { type: Function, required: true },
})

const rows = ref([])
const memuat = ref(true)
const error = ref("")

onMounted(async () => {
	try {
		rows.value = await props.muat(props.periode.name)
	} catch (err) {
		error.value = messageOf(err)
	} finally {
		memuat.value = false
	}
})

const rp = (v) => `Rp ${formatNumber(v)}`
const rentang = computed(() => {
	const p = props.periode
	const awal = props.tanggal(p.tanggal_buka)
	const akhir = props.tanggal(p.tanggal_tutup)
	return awal && akhir ? `${awal} – ${akhir}` : awal || akhir || p.name
})

const STATUS = {
	Diajukan: {
		label: __("Menunggu accounting"),
		chip: "bg-[#FFF4DB] text-[#7A5200]",
		kotak: "bg-[#FFF8E6] text-[#5C3D00]",
	},
	"Perlu Perbaikan": {
		label: __("Perlu perbaikan"),
		chip: "bg-[#FFF4DB] text-[#7A5200]",
		kotak: "bg-[#FFF8E6] text-[#5C3D00]",
	},
	Divalidasi: {
		label: __("Selesai"),
		chip: "bg-[#E3F4E8] text-[#1F6B3A]",
		kotak: "bg-[#E3F4E8] text-[#1F6B3A]",
	},
}
const status = computed(() => {
	// Validated, but the follow-up money has not moved yet: one step is left.
	const m = props.periode.mutasi_tindak_lanjut
	if (props.periode.status === "Divalidasi" && m?.status === "Menunggu")
		return {
			label:
				m.jenis === "Kirim ke Cabang"
					? __("Dana menunggu diterima")
					: __("Serahkan dana"),
			chip: "bg-[#FFF4DB] text-[#7A5200]",
			kotak: "bg-[#FFF8E6] text-[#5C3D00]",
		}
	return (
		STATUS[props.periode.status] || {
			label: props.periode.status,
			chip: "bg-[#F1F2F4] text-[#5F6B78]",
			kotak: "bg-[#F5F6F8]",
		}
	)
})

// What the head of store has to do next, in one sentence.
const langkah = computed(() => {
	const p = props.periode
	if (p.status === "Diajukan")
		return __(
			"Accounting sedang memeriksa pengeluaran periode ini. Tidak ada yang perlu Anda lakukan.",
		)
	if (p.status === "Perlu Perbaikan")
		return __(
			"Perbaiki pengeluaran yang diberi catatan, lalu tekan Ajukan ulang di halaman Kas Kecil.",
		)
	if (p.status !== "Divalidasi") return p.status
	const m = p.mutasi_tindak_lanjut
	const ditolak = (p.ditolak || []).reduce((t, r) => t + Number(r.total || 0), 0)
	if (!m)
		return ditolak > 0
			? __(
					"Sudah selesai, saldo tetap di toko. Transaksi ditolak Rp {0} tidak memotong saldo: kembalikan uangnya ke kas kecil.",
					[formatNumber(ditolak)],
				)
			: __("Sudah selesai, saldo tetap di toko. Tidak ada uang yang perlu dikirim atau dikembalikan.")
	if (m.jenis === "Kirim ke Cabang") {
		if (m.status === "Selesai")
			return __(
				"Sudah divalidasi. Tambahan dana Rp {0} sampai plafon sudah Anda terima.",
				[formatNumber(m.jumlah)],
			)
		if (m.status === "Menunggu")
			return __(
				"Sudah divalidasi. Accounting mengirim tambahan dana Rp {0} sampai plafon: tekan Terima di halaman Kas Kecil saat uangnya sampai.",
				[formatNumber(m.jumlah)],
			)
	}
	if (m.jenis === "Setor ke Finance") {
		if (m.status === "Selesai")
			return __(
				"Sudah divalidasi. Dana Rp {0} sudah dikembalikan ke accounting.",
				[formatNumber(m.jumlah)],
			)
		if (m.status === "Menunggu")
			return __(
				"Sudah divalidasi. Serahkan dana kas kecil Rp {0} ke accounting; accounting yang menandai sudah diterima.",
				[formatNumber(m.jumlah)],
			)
	}
	return __("Sudah divalidasi. Tindak lanjut dana {0}.", [m.status])
})

const ringkasan = computed(() => {
	const p = props.periode
	const s = Number(p.selisih || 0)
	const baris = [
		{ label: __("Saldo awal"), nilai: rp(p.saldo_awal) },
		{ label: __("Dana masuk"), nilai: rp(p.total_terima) },
		{ label: __("Pengeluaran"), nilai: rp(p.total_pengeluaran) },
		{ label: __("Saldo seharusnya"), nilai: rp(p.saldo_seharusnya) },
		{ label: __("Dana dihitung saat tutup"), nilai: rp(p.uang_dihitung) },
		{
			label: __("Selisih"),
			nilai:
				s === 0
					? __("Pas")
					: `${s < 0 ? __("Kurang") : __("Lebih")} ${rp(Math.abs(s))}`,
			kelas:
				s < 0 ? "text-[#8F2C1A]" : s > 0 ? "text-[#7A5200]" : "text-[#1F6B3A]",
		},
	]
	if (Number(p.total_setor))
		baris.splice(2, 0, { label: __("Dikembalikan"), nilai: rp(p.total_setor) })
	if (s < 0 && p.penanganan_selisih)
		baris.push({ label: __("Kekurangan"), nilai: p.penanganan_selisih })
	return baris
})
</script>
