<template>
	<component :is="asPage ? PageFrame : Dialog" v-model="show" :options="{ title: judul, size: 'xl' }">
		<template #body-content>
			<div class="max-h-[65vh] overflow-y-auto pr-1 pb-2 space-y-4">
				<div v-if="asPage && memuat && !context.cabang.length" class="space-y-4" data-test="kaskecil-skeleton" aria-hidden="true">
					<SkeletonBlock height="82px" radius="12px" />
					<SkeletonBlock height="200px" radius="12px" />
					<SkeletonBlock v-for="n in 3" :key="n" height="52px" radius="12px" />
				</div>
				<div v-else-if="!context.cabang.length" class="text-sm text-gray-500">
					{{ __("Anda bukan kepala toko atau wakil cabang mana pun.") }}
				</div>

				<!-- Pilih cabang: hanya kalau kepala toko mengawasi lebih dari satu cabang. -->
				<div v-if="context.cabang.length > 1">
					<label class="text-xs font-medium text-gray-500">{{ __("Cabang") }}</label>
					<select
						v-model="form.cabang"
						class="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
						@change="onCabangChanged"
					>
						<option v-for="cab in context.cabang" :key="cab.warehouse_group" :value="cab.warehouse_group">
							{{ cab.label || cab.warehouse_group }}
						</option>
					</select>
				</div>

				<template v-if="form.cabang">
					<!-- Saldo seharusnya. -->
					<div class="rounded-lg border border-gray-200 bg-gray-50 p-3">
						<div class="flex items-center gap-2">
							<svg class="h-4 w-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor"
								stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
								<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4" />
								<path d="M4 6v12a2 2 0 0 0 2 2h14v-4" />
								<path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
							</svg>
							<span class="text-xs text-gray-500">{{ __("Saldo seharusnya di tangan") }}</span>
						</div>
						<div class="mt-1 text-lg font-semibold">Rp {{ formatNumber(saldo.seharusnya) }}</div>
						<div v-if="periodeName" class="text-xs text-gray-500">
							{{ __("Status periode") }}: {{ statusTeks }}
							<span v-if="!periodeTerbuka && saldo.nyata">
								· {{ __("Uang dihitung saat tutup") }} Rp {{ formatNumber(saldo.nyata) }}
							</span>
						</div>
						<div v-if="!periodeName" class="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
							{{ __("Belum ada dana. Minta Accounts Manager mengirim dana awal untuk cabang ini.") }}
						</div>
					</div>

					<!-- Dana yang menunggu diterima. -->
					<div v-if="menunggu.length" class="rounded-lg border border-blue-200 bg-blue-50 p-3">
						<div v-for="m in menunggu" :key="m.name" class="flex items-center justify-between gap-2">
							<span class="text-sm text-blue-900">
								{{ __("Dana Rp {0} dari finance menunggu diterima", [formatNumber(m.jumlah)]) }}
							</span>
							<Button :label="__('Terima')" size="sm" :loading="saving" @click="terimaDana(m)" />
						</div>
					</div>

					<!-- Pengeluaran yang harus diperbaiki. -->
					<div v-if="perluPerbaikan.length" class="rounded-lg border border-amber-200 bg-amber-50 p-3">
						<div class="flex items-start gap-2">
							<svg class="mt-0.5 h-4 w-4 shrink-0 text-amber-600" viewBox="0 0 24 24" fill="none"
								stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
								aria-hidden="true">
								<path d="M12 9v4" /><path d="M12 17h.01" />
								<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
							</svg>
							<div class="text-sm text-amber-900">
								{{ perluPerbaikan.length }} {{ __("pengeluaran perlu diperbaiki") }}
							</div>
						</div>
						<div class="mt-2 space-y-2">
							<div v-for="row in perluPerbaikan" :key="row.name" class="rounded border border-amber-200 bg-white p-2">
								<div class="flex justify-between gap-2 text-xs">
									<span class="font-medium">{{ row.jenis }}</span>
									<span class="font-medium">Rp {{ formatNumber(row.total) }}</span>
								</div>
								<div class="mt-1 text-xs text-amber-800">{{ row.catatan_validasi }}</div>
								<button class="mt-1 text-xs text-blue-600 underline" @click="ubah(row)">
									{{ __("Ubah") }}
								</button>
							</div>
						</div>
						<Button class="mt-2" size="sm" :loading="saving" @click="ajukanUlang">
							{{ __("Ajukan Ulang") }}
						</Button>
					</div>

					<!-- Pengeluaran yang ditolak finance (hanya info). -->
					<div v-if="ditolakRows.length" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
						<div class="font-medium">{{ __("Ditolak finance — akan ditagih ke kepala toko") }}</div>
						<div v-for="row in ditolakRows" :key="row.name" class="mt-1 text-xs">
							{{ row.jenis }} Rp {{ formatNumber(row.total) }}
							<span v-if="row.catatan_validasi">({{ __("alasan") }}: {{ row.catatan_validasi }})</span>
						</div>
					</div>

					<!-- Catat pengeluaran. -->
					<div v-if="canRecord" class="rounded-lg border border-gray-200 p-3">
						<div class="text-sm font-semibold">{{ __("Catat Pengeluaran") }}</div>

						<label class="mt-2 block text-xs font-medium text-gray-500">{{ __("Jenis") }}</label>
						<select v-model="form.jenis" class="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm">
							<option value="">{{ __("Pilih jenis") }}</option>
							<option v-for="j in context.jenis" :key="j.name" :value="j.name">
								{{ j.batas ? `${j.name} (maks Rp ${formatNumber(j.batas)})` : j.name }}
							</option>
						</select>

						<label class="mt-2 block text-xs font-medium text-gray-500">{{ __("Nominal") }}</label>
						<input
							ref="totalInput"
							:value="totalShown"
							type="text"
							inputmode="numeric"
							:placeholder="__('Rp 0')"
							class="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-right text-sm"
							@input="onTotalInput"
						/>
						<div v-if="batasTerlampaui" class="mt-1 text-xs text-red-600">
							{{ batasTerlampaui }}
						</div>

						<label class="mt-2 block text-xs font-medium text-gray-500">{{ __("Cara Bayar") }}</label>
						<select v-model="form.cara_bayar" class="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm">
							<option value="Tunai">Tunai</option>
							<option value="Non-Tunai">Non-Tunai</option>
						</select>

						<label class="mt-2 block text-xs font-medium text-gray-500">{{ __("Penerima") }}</label>
						<input
							v-model="form.penerima"
							type="text"
							:placeholder="__('Kepada siapa uang diberikan')"
							class="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
						/>

						<label class="mt-2 block text-xs font-medium text-gray-500">{{ __("Keterangan") }}</label>
						<textarea
							v-model="form.keterangan"
							rows="2"
							:placeholder="__('Kegiatan apa dan untuk siapa')"
							class="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
						></textarea>

						<label class="mt-2 block text-xs font-medium text-gray-500">{{ __("Foto bukti") }}</label>
						<input ref="fileInput" type="file" accept="image/*" class="mt-1 block w-full text-xs" @change="onFileChosen" />
						<div v-if="form.bukti" class="mt-2 w-24">
							<img :src="form.bukti" alt="Bukti" class="w-24 rounded border" />
						</div>

						<div v-if="error" class="mt-2 whitespace-pre-wrap text-xs text-red-600">{{ error }}</div>

						<Button
							class="mt-3 w-full"
							:label="form.name ? __('Simpan Perubahan') : __('Catat Pengeluaran')"
							:disabled="!canSave || saving || uploading"
							:loading="saving"
							@click="simpan"
						/>
					</div>

					<!-- Daftar pengeluaran periode ini. -->
					<div>
						<div class="text-sm font-semibold">{{ __("Pengeluaran Periode Ini") }}</div>
						<div v-if="!rows.length" class="mt-1 text-sm text-gray-500">
							{{ __("Belum ada pengeluaran.") }}
						</div>
						<div v-for="row in rows" :key="row.name" class="mt-2 rounded-md border border-gray-200 p-2">
							<div class="flex justify-between gap-2">
								<span class="text-sm font-medium">{{ row.jenis }}</span>
								<span class="text-sm font-medium">Rp {{ formatNumber(row.total) }}</span>
							</div>
							<div class="mt-1 text-xs text-gray-500">
								{{ row.cara_bayar }} · {{ row.penerima }} · {{ statusValidasi(row.status_validasi) }}
							</div>
							<div v-if="row.status_validasi === 'Perlu Perbaikan'" class="mt-1 text-xs text-amber-700">
								{{ row.catatan_validasi }}
							</div>
							<div v-if="bolehUbah(row)" class="mt-1 flex gap-2 text-xs">
								<button class="text-blue-600 underline" @click="ubah(row)">{{ __("Ubah") }}</button>
								<button class="text-red-600 underline" @click="hapus(row)">{{ __("Hapus") }}</button>
							</div>
						</div>
					</div>

					<!-- Tutup periode. -->
					<div v-if="canClose" class="rounded-lg border border-gray-200 p-3">
						<div class="text-sm font-semibold">{{ __("Tutup Periode") }}</div>
						<div class="mt-1 text-xs text-gray-500">
							{{ __("Saldo seharusnya di tangan") }} Rp {{ formatNumber(saldo.seharusnya) }}
						</div>
						<label class="mt-2 block text-xs font-medium text-gray-500">
							{{ __("Total dana di tangan (tunai + saldo rekening)") }}
						</label>
						<input
							v-model="tutupNominal"
							type="text"
							inputmode="numeric"
							:placeholder="__('Total dana di tangan')"
							class="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-right text-sm"
						/>
						<div v-if="selisihTampil !== null" class="mt-1 text-xs" :class="selisihTampil < 0 ? 'text-red-600' : 'text-emerald-700'">
							{{ selisihTampil < 0 ? __('Kurang') : __('Lebih') }} Rp {{ formatNumber(Math.abs(selisihTampil)) }}
						</div>
						<div v-if="error" class="mt-2 whitespace-pre-wrap text-xs text-red-600">{{ error }}</div>
						<Button
							class="mt-2 w-full"
							:label="__('Tutup Periode')"
							:disabled="!tutupDigits || saving"
							:loading="saving"
							@click="tutupPeriode"
						/>
					</div>
				</template>
			</div>
		</template>
	</component>
</template>

<script setup>
import PageFrame from "@/components/mobile/PageFrame.vue"
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import { confirmAction } from "@/composables/useConfirm"
import { useTopProgress } from "@/composables/useTopProgress"
import { call } from "@/utils/apiWrapper"
import { Button, Dialog } from "frappe-ui"
import { computed, onMounted, reactive, ref, watch } from "vue"

const METHOD = "nextend.kas_kecil"

const props = defineProps({
	modelValue: Boolean,
	offline: { type: Boolean, default: false },
	// Phone layout: render the content as a page instead of a Dialog
	asPage: { type: Boolean, default: false },
})
const emit = defineEmits(["update:modelValue", "saved"])

const show = ref(props.modelValue)
const context = ref({ allowed: false, cabang: [], jenis: [], periode_lalu: [] })
const rows = ref([])
const perbaikanRows = ref([])
const fileInput = ref(null)
const totalInput = ref(null)
const saving = ref(false)
const memuat = ref(false)
const progress = useTopProgress()
const uploading = ref(false)
const error = ref("")
const tutupNominal = ref("")

const form = reactive(emptyForm())

function emptyForm() {
	return {
		cabang: "",
		name: "",
		jenis: "",
		total: null,
		cara_bayar: "Tunai",
		penerima: "",
		keterangan: "",
		bukti: "",
	}
}

const cabangAktif = computed(() =>
	(context.value.cabang || []).find((c) => c.warehouse_group === form.cabang),
)
const judul = computed(() =>
	form.cabang ? `${__("Kas Kecil")} — ${cabangAktif.value?.label || form.cabang}` : __("Kas Kecil"),
)
const periodeName = computed(() => cabangAktif.value?.periode || "")
const statusTeks = computed(() => cabangAktif.value?.status || "")
const saldo = computed(() => ({
	seharusnya: Number(cabangAktif.value?.saldo_seharusnya || 0),
	nyata: Number(cabangAktif.value?.uang_dihitung || 0),
}))
const menunggu = computed(() => cabangAktif.value?.mutasi_menunggu || [])
const periodePerbaikan = computed(
	() =>
		(context.value.periode_lalu || []).find(
			(p) =>
				p.warehouse_group === form.cabang && p.status === "Perlu Perbaikan",
		) || null,
)
const perluPerbaikan = computed(() => perbaikanRows.value)
const ditolakRows = computed(() =>
	(context.value.periode_lalu || [])
		.filter((p) => p.warehouse_group === form.cabang)
		.flatMap((p) => p.ditolak || []),
)
const periodeTerbuka = computed(() => statusTeks.value === "Terbuka")
const canRecord = computed(() => periodeTerbuka.value)
const canClose = computed(() => periodeTerbuka.value)

watch(
	() => props.modelValue,
	(value) => {
		show.value = value
		if (value) open()
	},
)
watch(show, (value) => emit("update:modelValue", value))

// As a page the component is mounted already open
onMounted(() => props.modelValue && open())

const nf = new Intl.NumberFormat("id-ID")
// Batas aman Number: lebih dari ini angkanya mulai dibulatkan sendiri.
const MAX_DIGITS = 15

function formatNumber(value) {
	return nf.format(Number(value) || 0)
}

const totalShown = computed(() =>
	form.total == null ? "" : nf.format(form.total),
)

function onTotalInput(event) {
	const input = event.target
	const before = input.value
		.slice(0, input.selectionStart)
		.replace(/\D/g, "").length
	const digits = input.value.replace(/\D/g, "").slice(0, MAX_DIGITS)
	const text = digits ? nf.format(Number(digits)) : ""
	input.value = text
	putCaret(input, text, before)
	form.total = digits ? Number(digits) : null
}

function putCaret(input, text, digitsBefore) {
	let at = 0
	let seen = 0
	while (seen < digitsBefore && at < text.length) {
		if (text[at] >= "0" && text[at] <= "9") seen += 1
		at += 1
	}
	input.setSelectionRange(at, at)
}

function messageOf(err) {
	return err?.messages?.join("\n") || err?.message || String(err)
}

const batasJenis = computed(() => {
	const row = (context.value.jenis || []).find((j) => j.name === form.jenis)
	return row ? Number(row.batas || 0) : 0
})

const batasTerlampaui = computed(() => {
	if (!batasJenis.value || !form.total) return ""
	if (form.total <= batasJenis.value) return ""
	return `${form.jenis} maksimal Rp ${formatNumber(batasJenis.value)} per transaksi, Anda mengisi Rp ${formatNumber(form.total)}.`
})

const tutupDigits = computed(() =>
	tutupNominal.value ? Number(tutupNominal.value.replace(/\D/g, "")) : null,
)

const selisihTampil = computed(() => {
	if (tutupDigits.value == null) return null
	return tutupDigits.value - saldo.value.seharusnya
})

const canSave = computed(
	() =>
		!props.offline &&
		!uploading.value &&
		!!form.cabang &&
		!!form.jenis &&
		Number(form.total) > 0 &&
		!batasTerlampaui.value &&
		form.penerima.trim() &&
		form.keterangan.trim() &&
		!!form.bukti,
)

function statusValidasi(status) {
	return (
		{
			"": "Belum diputuskan",
			"Perlu Perbaikan": "Perlu Perbaikan",
			Diterima: "Diterima",
			Ditolak: "Ditolak",
		}[status || ""] || status
	)
}

function bolehUbah(row) {
	if (row.docstatus === 1) return false
	return periodeTerbuka.value || row.status_validasi === "Perlu Perbaikan"
}

async function open() {
	Object.assign(form, emptyForm())
	rows.value = []
	perbaikanRows.value = []
	error.value = ""
	tutupNominal.value = ""
	if (fileInput.value) fileInput.value.value = ""
	if (props.offline) return
	await refresh()
}

async function refresh() {
	memuat.value = true
	progress.start()
	try {
		const ctx = (await call(`${METHOD}.get_context`)) || { allowed: false }
		context.value = ctx
		if (!form.cabang && ctx.cabang?.length)
			form.cabang = ctx.cabang[0].warehouse_group
		await loadRows()
	} catch (err) {
		context.value = { allowed: false }
		error.value = messageOf(err)
	} finally {
		memuat.value = false
		progress.done()
	}
}

async function loadRows() {
	rows.value = []
	perbaikanRows.value = []
	try {
		if (periodeName.value) {
			const data = await call(`${METHOD}.daftar`, {
				periode: periodeName.value,
			})
			rows.value = data?.rows || []
		}
		if (periodePerbaikan.value) {
			const data = await call(`${METHOD}.daftar`, {
				periode: periodePerbaikan.value.name,
			})
			perbaikanRows.value = (data?.rows || []).filter(
				(r) => r.status_validasi === "Perlu Perbaikan",
			)
		}
	} catch (err) {
		error.value = messageOf(err)
	}
}

async function onCabangChanged() {
	await loadRows()
}

async function uploadFile(file) {
	const body = new FormData()
	body.append("file", file, file.name)
	body.append("is_private", "0")
	const response = await fetch("/api/method/upload_file", {
		method: "POST",
		body,
		headers: { "X-Frappe-CSRF-Token": window.csrf_token || "" },
	})
	const data = await response.json()
	if (!response.ok) throw new Error(data?.exception || __("Upload gagal"))
	return data.message.file_url
}

async function onFileChosen(event) {
	const file = event.target.files?.[0]
	form.bukti = ""
	if (!file) return
	uploading.value = true
	try {
		form.bukti = await uploadFile(file)
	} catch (err) {
		error.value = messageOf(err)
	} finally {
		uploading.value = false
	}
}

function ubah(row) {
	Object.assign(form, {
		name: row.name,
		jenis: row.jenis,
		total: Number(row.total),
		cara_bayar: row.cara_bayar,
		penerima: row.penerima,
		keterangan: row.keterangan,
		bukti: row.bukti || "",
	})
}

async function hapus(row) {
	if (!(await confirmAction({ title: __("Hapus pengeluaran {0}?", [row.jenis]), danger: true }))) return
	try {
		await call(`${METHOD}.hapus`, { name: row.name })
		await loadRows()
	} catch (err) {
		error.value = messageOf(err)
	}
}

async function simpan() {
	if (saving.value) return
	saving.value = true
	error.value = ""
	try {
		await call(`${METHOD}.simpan`, {
			name: form.name || "",
			warehouse_group: form.cabang,
			jenis: form.jenis,
			total: Number(form.total),
			cara_bayar: form.cara_bayar,
			penerima: form.penerima,
			keterangan: form.keterangan,
			bukti: form.bukti,
		})
		Object.assign(form, emptyForm(), { cabang: form.cabang })
		if (fileInput.value) fileInput.value.value = ""
		await refresh()
		emit("saved")
	} catch (err) {
		error.value = messageOf(err)
	} finally {
		saving.value = false
	}
}

async function tutupPeriode() {
	if (saving.value) return
	saving.value = true
	error.value = ""
	try {
		await call(`${METHOD}.tutup_periode`, {
			warehouse_group: form.cabang,
			uang_dihitung: tutupDigits.value,
			periode: periodeName.value,
		})
		tutupNominal.value = ""
		await refresh()
		emit("saved")
	} catch (err) {
		error.value = messageOf(err)
	} finally {
		saving.value = false
	}
}

async function ajukanUlang() {
	if (saving.value) return
	saving.value = true
	error.value = ""
	try {
		await call(`${METHOD}.ajukan_ulang`, {
			periode: periodePerbaikan.value?.name,
		})
		await refresh()
	} catch (err) {
		error.value = messageOf(err)
	} finally {
		saving.value = false
	}
}

async function terimaDana(mutasi) {
	if (saving.value) return
	saving.value = true
	error.value = ""
	try {
		await call(`${METHOD}.terima_dana`, { name: mutasi.name })
		await refresh()
		emit("saved")
	} catch (err) {
		error.value = messageOf(err)
	} finally {
		saving.value = false
	}
}
</script>
