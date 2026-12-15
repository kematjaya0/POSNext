<template>
	<Dialog v-model="show" :options="{ title: judul, size: 'xl' }">
		<template #body-content>
			<div class="max-h-[65vh] overflow-y-auto pr-1 pb-2 space-y-4">
				<div v-if="!context.cabang.length" class="text-sm text-gray-500">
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
						<div v-if="beku" class="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800" data-test="kk-beku">
							<div>{{ alasanBeku }}</div>
							<div class="mt-1 font-medium">{{ __("Uang dihitung saat tutup") }} Rp {{ formatNumber(beku.uang_dihitung) }}</div>
						</div>
						<div v-if="terkunciSetor" class="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800" data-test="kk-kunci">
							{{ alasanTerkunci }}
						</div>
						<div v-if="dikembalikan" class="mt-2 rounded-md border border-gray-200 bg-white p-2 text-xs text-gray-600" data-test="kk-dikembalikan-info">
							{{ __("Dana kas kecil sudah dikembalikan ke accounting. Ajukan dana bila toko butuh kas kecil lagi.") }}
						</div>
						<div v-if="!periodeName && !beku && cabangAktif?.ada_pengaturan" class="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
							{{ __("Belum ada dana. Tekan Ajukan dana di bawah untuk meminta dana awal ke accounting.") }}
						</div>
					</div>

					<!-- Pengajuan dana ke accounting. -->
					<div v-if="pengajuan" class="rounded-lg border p-3 text-sm" :class="kartuKelas" data-test="pengajuan-kartu">
						<div class="font-medium" data-test="pengajuan-judul">{{ pengajuanJudul }}</div>
						<div v-if="pengajuan.alasan && pengajuan.status === 'Diajukan'" class="mt-1 text-xs opacity-80">
							{{ __("Alasan Anda") }}: {{ pengajuan.alasan }}
						</div>
						<div v-if="pengajuan.status === 'Ditolak' && pengajuan.catatan" class="mt-1 whitespace-pre-wrap text-xs" data-test="pengajuan-alasan-tolak">
							{{ __("Alasan accounting") }}: {{ pengajuan.catatan }}
						</div>
						<div v-if="pengajuan.status === 'Menunggu'" class="mt-1 text-xs opacity-80">
							<span v-if="pengajuan.catatan">{{ __("Catatan accounting") }}: {{ pengajuan.catatan }}. </span>
							<span v-if="pengajuan.no_referensi">{{ __("No. referensi") }} {{ pengajuan.no_referensi }}. </span>
							<span v-if="pengajuan.tanggal_bayar">{{ __("Dibayar tanggal") }} {{ pengajuan.tanggal_bayar }}.</span>
						</div>
						<button
							v-if="pengajuan.status === 'Diajukan'"
							type="button"
							class="mt-2 min-h-[40px] rounded-md border border-orange-300 bg-white px-3 text-xs font-medium text-orange-800 disabled:opacity-50"
							:disabled="ajukanBusy"
							data-test="pengajuan-batalkan"
							@click="batalkanPengajuan(confirmAction)"
						>
							{{ __("Batalkan pengajuan") }}
						</button>
						<div v-if="ajukanError && !ajukanBuka" class="mt-2 whitespace-pre-wrap text-xs text-red-700">{{ ajukanError }}</div>
					</div>

					<!-- Cabang tanpa baris Pengaturan Pengeluaran Kas: belum bisa mengajukan, jelaskan alasannya. -->
					<div
						v-if="!offline && cabangAktif && !cabangAktif.ada_pengaturan"
						class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
						data-test="ajukan-belum-diatur"
					>
						<div class="font-medium">{{ __("Kas kecil cabang {0} belum diatur", [cabangAktif.label || cabangAktif.warehouse_group]) }}</div>
						<div class="mt-1 text-xs">
							{{ __("Plafon dan akun kas kecil cabang ini belum diisi accounting, jadi dana belum bisa diajukan. Minta accounting mengisi cabang ini di Pengaturan Pengeluaran Kas.") }}
						</div>
					</div>

					<!-- Tombol & form ajukan dana (HP: lembar bawah, desktop: kartu di dialog). -->
					<div v-if="bolehAjukan" class="rounded-lg border border-gray-200 p-3">
						<template v-if="!ajukanBuka">
							<div class="flex items-center justify-between gap-2">
								<div class="text-xs text-gray-500">
									{{ terkunciSetor ? alasanTerkunci : sisaJatah > 0 ? __("Butuh tambahan dana? Minta ke accounting dari sini.") : __("Saldo sudah mencapai plafon Rp {0}.", [formatNumber(plafonAktif)]) }}
								</div>
								<Button
									:label="__('Ajukan dana')"
									size="sm"
									:disabled="sisaJatah <= 0 || terkunciSetor"
									data-test="ajukan-buka"
									@click="ajukanBuka = true"
								/>
							</div>
						</template>
						<KasKecilAjukanForm
							v-if="ajukanBuka"
							:plafon="plafonAktif"
							:sisa-jatah="sisaJatah"
							:busy="ajukanBusy"
							:error="ajukanError"
							@submit="ajukanDana"
							@cancel="tutupAjukan"
						/>
					</div>

					<!-- Dana yang menunggu diterima. -->
					<div v-if="menunggu.length" class="rounded-lg border border-blue-200 bg-blue-50 p-3">
						<div v-for="m in menunggu" :key="m.name" class="flex items-center justify-between gap-2">
							<span class="text-sm text-blue-900">
								{{ __("Dana Rp {0} dari finance menunggu diterima", [formatNumber(m.jumlah)]) }}
							</span>
							<Button :label="__('Terima')" size="sm" :loading="saving" :disabled="!!beku" :title="beku ? alasanBeku : ''" @click="terimaDana(m)" />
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
						<div class="font-medium">{{ __("Ditolak finance: tidak memotong saldo, kembalikan uangnya ke kas kecil") }}</div>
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
								<button class="text-red-600 underline" @click="hapus(row, confirmAction)">{{ __("Hapus") }}</button>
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
	</Dialog>
</template>

<script setup>
import KasKecilAjukanForm from "@/components/sale/KasKecilAjukanForm.vue"
import { confirmAction } from "@/composables/useConfirm"
import { formatNumber, useKasKecil } from "@/composables/useKasKecil"
import { Button, Dialog } from "frappe-ui"
import { computed, ref, watch } from "vue"

// Desktop (cashier screen) dialog. The phone layout uses mobile/kaskecil/KasKecilPage.vue.
const props = defineProps({
	modelValue: Boolean,
	offline: { type: Boolean, default: false },
})
const emit = defineEmits(["update:modelValue", "saved"])

const show = ref(props.modelValue)
const totalInput = ref(null)
const {
	context,
	rows,
	perbaikanRows,
	fileInput,
	saving,
	uploading,
	error,
	tutupNominal,
	form,
	ajukanBusy,
	ajukanBuka,
	ajukanError,
	cabangAktif,
	periodeName,
	statusTeks,
	saldo,
	menunggu,
	pengajuan,
	plafonAktif,
	sisaJatah,
	bolehAjukan,
	pengajuanJudul,
	ditolakRows,
	periodeTerbuka,
	beku,
	alasanBeku,
	terkunciSetor,
	alasanTerkunci,
	dikembalikan,
	bolehCatat,
	totalShown,
	batasTerlampaui,
	tutupDigits,
	selisihTampil,
	canSave,
	onTotalInput,
	statusValidasi,
	bolehUbah,
	open,
	loadRows,
	onFileChosen,
	ubah,
	hapus,
	simpan,
	tutupPeriode,
	ajukanUlang,
	terimaDana,
	tutupAjukan,
	ajukanDana,
	batalkanPengajuan,
} = useKasKecil({ offline: () => props.offline, onSaved: () => emit("saved") })

const judul = computed(() =>
	form.cabang ? `${__("Kas Kecil")} — ${cabangAktif.value?.label || form.cabang}` : __("Kas Kecil"),
)
const kartuKelas = computed(
	() =>
		({
			Diajukan: "border-orange-200 bg-orange-50 text-orange-900",
			Menunggu: "border-emerald-200 bg-emerald-50 text-emerald-900",
			Ditolak: "border-red-200 bg-red-50 text-red-900",
		})[pengajuan.value?.status] || "border-gray-200 bg-gray-50",
)
const perluPerbaikan = computed(() => perbaikanRows.value)
const canRecord = computed(() => bolehCatat.value)
const canClose = computed(() => bolehCatat.value)

watch(
	() => props.modelValue,
	(value) => {
		show.value = value
		if (value) open()
	},
)
watch(show, (value) => emit("update:modelValue", value))

async function onCabangChanged() {
	await loadRows()
}
</script>
