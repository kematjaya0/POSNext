<template>
	<BottomSheet
		:model-value="modelValue"
		test-prefix="appr-detail"
		z-class="z-[450]"
		panel-class="!pb-0"
		labelledby="appr-detail-title"
		@update:model-value="onSheetToggle"
	>
		<div v-if="card" class="flex min-h-0 flex-col text-[#36414C]">
			<div class="sticky top-0 z-10 -mx-4 flex items-start gap-3 bg-white px-4 pb-2 pt-1" data-test="detail-header">
				<div class="min-w-0 flex-1">
					<div class="text-xs font-semibold uppercase tracking-wide text-[#B83A23]" data-test="detail-title">
						{{ card.title }}
					</div>
					<h2 id="appr-detail-title" class="mt-1 break-words text-lg font-bold leading-snug" data-test="detail-subject">
						{{ card.subject }}
					</h2>
					<div v-if="amountLabel" class="mt-0.5 text-2xl font-bold" data-test="detail-amount">{{ amountLabel }}</div>
				</div>
				<button
					type="button"
					class="-me-2 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-[#5F6B78]"
					:aria-label="__('Tutup')"
					data-test="detail-close"
					@click="close"
				>
					<MobileIcon name="x" class="h-6 w-6" />
				</button>
			</div>

			<p
				v-if="card.notice"
				class="mt-3 rounded-xl px-3 py-2 text-sm"
				:class="card.notice.tone === 'danger' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'"
				data-test="detail-notice"
			>
				{{ card.notice.text }}
			</p>

			<dl v-if="card.facts.length" class="mt-4 grid grid-cols-[104px_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm" data-test="detail-facts">
				<template v-for="f in card.facts" :key="f.label">
					<dt class="text-[#5F6B78]">{{ f.label }}</dt>
					<dd class="break-words font-medium">{{ f.value }}</dd>
				</template>
			</dl>

			<p
				v-for="(p, i) in card.paragraphs"
				:key="i"
				class="mt-3 whitespace-pre-line break-words text-sm leading-relaxed"
				:class="p.tone === 'muted' ? 'text-[#5F6B78]' : ''"
				data-test="detail-paragraph"
			>
				{{ p.text }}
			</p>

			<div v-if="card.kartu.length" class="mt-4 grid grid-cols-1 gap-2.5" data-test="detail-kartu">
				<div
					v-for="k in card.kartu"
					:key="k.key"
					class="rounded-2xl border px-4 py-3"
					:class="KARTU[k.tone || ''] || KARTU['']"
					:data-test="`kartu-${k.key}`"
				>
					<div class="text-[13px]" :class="k.tone === 'emphasis' ? 'opacity-90' : 'text-[#5F6B78]'">{{ k.label }}</div>
					<div class="mt-0.5 text-xl font-extrabold tabular-nums" :class="k.tone === 'danger' ? 'text-[#B42318]' : k.tone === 'ok' ? 'text-[#067647]' : ''">{{ k.value }}</div>
					<div v-if="k.sub" class="mt-0.5 break-words text-[13px]" :class="k.tone === 'emphasis' ? 'opacity-90' : 'text-[#5F6B78]'">{{ k.sub }}</div>
					<div v-if="k.note" class="mt-1.5 break-words text-[13px] font-medium text-[#36414C]">{{ k.note }}</div>
				</div>
			</div>

			<section v-for="sec in sections" :key="sec.title" class="mt-4" data-test="detail-section">
				<details v-if="sec.collapsible" class="group" data-test="detail-collapse">
					<summary class="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-[#5F6B78] [&::-webkit-details-marker]:hidden">
						<span>{{ sec.title }}</span>
						<span class="text-[#B83A23] group-open:hidden">{{ __("Lihat") }}</span>
						<span class="hidden text-[#B83A23] group-open:inline">{{ __("Tutup") }}</span>
					</summary>
					<ul class="divide-y divide-gray-100 rounded-xl border border-gray-200">
						<li v-for="(ln, i) in sec.lines" :key="i" class="px-3 py-2.5" data-test="detail-line">
							<div class="flex items-start justify-between gap-3">
								<span class="min-w-0 break-words text-sm font-medium">{{ ln.title }}</span>
								<span v-if="ln.right" class="flex-shrink-0 text-end text-sm font-semibold">{{ ln.right }}</span>
							</div>
							<div v-if="ln.sub" class="mt-0.5 break-words text-[13px] text-[#5F6B78]">{{ ln.sub }}</div>
						</li>
					</ul>
				</details>
				<template v-else>
					<h3 class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">{{ sec.title }}</h3>
					<ul class="divide-y divide-gray-100 rounded-xl border border-gray-200">
						<li v-for="(ln, i) in sec.lines" :key="i" class="px-3 py-2.5" data-test="detail-line">
							<div class="flex items-start justify-between gap-3">
								<span class="min-w-0 break-words text-sm font-medium" :class="ln.tone === 'muted' ? 'text-[#5F6B78]' : ''">{{ ln.title }}</span>
								<span
									v-if="ln.right"
									class="flex-shrink-0 text-end text-sm font-semibold"
									:class="ln.tone === 'danger' ? 'text-[#C53030]' : ''"
								>
									{{ ln.right }}
								</span>
							</div>
							<div v-if="ln.sub" class="mt-0.5 break-words text-[13px] text-[#5F6B78]">{{ ln.sub }}</div>
							<div v-if="ln.note" class="mt-0.5 break-words text-[13px] text-[#5F6B78]">{{ ln.note }}</div>
						</li>
					</ul>
				</template>
			</section>
			<div v-if="card.rincian && loadingRincian" class="mt-2 text-xs text-[#5F6B78]" data-test="rincian-loading">
				{{ __("Memuat rincian harga...") }}
			</div>

			<div v-if="card.videos?.length" class="mt-4" data-test="detail-video">
				<VideoDaftar :video="card.videos" />
			</div>

			<div v-if="card.fotos.length" class="mt-4 flex flex-wrap gap-2" data-test="detail-foto">
				<a
					v-for="(url, i) in card.fotos"
					:key="url"
					:href="url"
					target="_blank"
					rel="noopener"
					class="block h-16 w-16 overflow-hidden rounded-lg border border-gray-200"
					:aria-label="__('Buka foto {0}', [i + 1])"
				>
					<img :src="url" class="h-full w-full object-cover" loading="lazy" alt="" />
				</a>
			</div>

			<fieldset v-if="card.choice" class="mt-4" data-test="detail-choice">
				<legend class="mb-1.5 text-sm font-semibold">
					{{ card.choiceLabel || __("Uang transfer pelanggan {0}", [card.choiceAmount]) }}
				</legend>
				<div class="flex flex-col gap-2" role="radiogroup">
					<button
						v-for="opsi in OPSI"
						:key="opsi.value"
						type="button"
						role="radio"
						:aria-checked="perlakuan === opsi.value"
						class="rounded-xl border-2 px-3 py-3 text-start"
						:class="perlakuan === opsi.value ? 'border-[#B83A23] bg-[#FDF3F1]' : 'border-gray-200 bg-white'"
						:data-test="`pilih-${opsi.value}`"
						@click="perlakuan = opsi.value"
					>
						<span class="block text-sm font-semibold">{{ opsi.label }}</span>
						<span class="mt-0.5 block text-[13px] text-[#5F6B78]">{{ opsi.keterangan }}</span>
					</button>
				</div>
			</fieldset>

			<div v-if="opnameAktif && ops.preview[card.id]" class="mt-4" data-test="opname-pratinjau">
				<p
					v-if="ops.preview[card.id].hambatan.length"
					class="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900"
					data-test="hambatan"
				>
					<span v-for="h in ops.preview[card.id].hambatan" :key="h" class="block">{{ h }}</span>
				</p>
				<div
					v-for="r in ops.preview[card.id].items"
					:key="r.item_code"
					class="mb-2 rounded-xl border border-gray-200 p-3"
					:data-test="`baris-${r.item_code}`"
				>
					<div class="text-sm font-semibold">{{ shortName(r.item_name, card.row.brand) }}</div>
					<div v-if="r.saldo_awal" class="mt-0.5 text-[13px] text-[#5F6B78]" data-test="saldo-awal">
						{{ __("Saldo awal {0} ml · {1}", [angka(r.sisa_ml), rupiah(ops.nilaiAwal(card.row, r))]) }}
						{{ __("(isi kanister saat mulai dicatat, bukan susut)") }}
					</div>
					<div v-else class="mt-0.5 text-[13px] text-[#5F6B78]">
						{{
							__("Fisik {0} ml · Komputer {1} ml · Susut {2} · {3}% · Jadi biaya penyesuaian {4}", [
								angka(r.sisa_ml),
								angka(r.saldo_ml),
								susut(r.susut_ml),
								angka(r.susut_persen),
								rupiah(r.rp_reklas),
							])
						}}
					</div>
					<label
						v-if="r.perlu_hpp || r.susut_ml < 0 || (r.saldo_awal && r.sisa_ml > 0)"
						class="mt-2 block text-[13px] text-[#5F6B78]"
					>
						{{ __("HPP per ml") }}
						<input
							v-model="ops.hpp[card.id][r.item_code]"
							type="text"
							inputmode="decimal"
							class="mt-1 block h-12 w-full rounded-xl border border-gray-300 px-3 text-base text-[#36414C]"
							:data-test="`hpp-${r.item_code}`"
						/>
					</label>
					<label class="mt-2 block text-[13px]" :class="r.perlu_catatan ? 'font-semibold text-[#C53030]' : 'text-[#5F6B78]'">
						{{ r.perlu_catatan ? __("Wajib: fisik lebih dari komputer") : __("Catatan") }}
						<input
							v-model="ops.catatan[card.id][r.item_code]"
							type="text"
							class="mt-1 block h-12 w-full rounded-xl border border-gray-300 px-3 text-base font-normal text-[#36414C]"
							:data-test="`catatan-${r.item_code}`"
						/>
					</label>
				</div>
				<p class="text-xs text-[#5F6B78]" data-test="ambang">
					{{
						__("Susut sampai {0}% tetap di HPP Tinta; kelebihannya dipindah ke Penyesuaian Persediaan.", [
							angka(ops.preview[card.id].ambang_persen),
						])
					}}
				</p>
			</div>

			<p
				v-if="error && !(card.approve || card.reject)"
				class="mt-4 whitespace-pre-line break-words rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"
				role="alert"
				data-test="detail-error"
			>
				{{ error }}
			</p>
			<div
				v-if="card.approve || card.reject"
				class="sticky bottom-0 -mx-4 mt-4 border-t border-gray-100 bg-white px-4 pt-3"
				style="padding-bottom: calc(0.75rem + env(safe-area-inset-bottom))"
				data-test="detail-actions"
			>
				<p
					v-if="error"
					class="mb-2 max-h-32 overflow-y-auto whitespace-pre-line break-words rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"
					role="alert"
					data-test="detail-error"
				>
					{{ error }}
				</p>
				<p v-if="nonaktif" class="mb-2 text-[13px] text-amber-800" data-test="detail-nonaktif">{{ nonaktif }}</p>
				<div class="flex gap-3">
					<button
						v-if="card.reject"
						type="button"
						class="min-h-[48px] flex-1 rounded-[14px] border border-gray-300 bg-white px-3 text-sm font-semibold text-[#36414C] disabled:opacity-50"
						:disabled="isBusy"
						data-test="aksi-tolak"
						@click="bukaAlasan"
					>
						{{ card.reject.label }}
					</button>
					<button
						v-if="card.approve"
						type="button"
						class="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-[#B83A23] px-3 text-sm font-semibold text-white disabled:opacity-50"
						:disabled="isBusy || Boolean(nonaktif)"
						:aria-busy="isBusy && !alasanOpen ? 'true' : undefined"
						data-test="aksi-setujui"
						@click="setujui"
					>
						<MobileSpinner v-if="isBusy && !alasanOpen" />
						{{ approveLabel }}
					</button>
				</div>
			</div>
		</div>
	</BottomSheet>

	<BottomSheet
		v-model="alasanOpen"
		test-prefix="appr-reason"
		z-class="z-[550]"
		panel-class="pt-0"
		labelledby="appr-reason-title"
	>
		<div v-if="card?.reject" class="text-[#36414C]">
			<h2 id="appr-reason-title" class="text-base font-semibold" data-test="reason-title">{{ card.reject.title }}</h2>
			<p class="mt-0.5 break-words text-[13px] text-[#5F6B78]">{{ card.subject }}</p>
			<label class="mt-3 block text-sm font-medium" for="appr-alasan">
				{{ card.reject.required ? __("Alasan (wajib)") : __("Alasan (boleh dikosongkan)") }}
			</label>
			<textarea
				id="appr-alasan"
				v-model="alasan"
				rows="4"
				class="mt-1 block w-full rounded-xl border border-gray-300 px-3 py-2 text-base"
				:placeholder="card.reject.placeholder"
				data-test="reason-input"
			/>
			<p
				v-if="error"
				class="mt-2 whitespace-pre-line break-words rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"
				role="alert"
				data-test="reason-error"
			>
				{{ error }}
			</p>
			<div class="mt-4 flex gap-3">
				<button
					type="button"
					class="min-h-[48px] flex-1 rounded-[14px] border border-gray-300 bg-white px-3 text-sm font-semibold"
					:disabled="isBusy"
					data-test="reason-cancel"
					@click="alasanOpen = false"
				>
					{{ __("Tidak jadi") }}
				</button>
				<button
					type="button"
					class="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-[#B83A23] px-3 text-sm font-semibold text-white disabled:opacity-50"
					:disabled="isBusy || (card.reject.required && !alasan.trim())"
					:aria-busy="isBusy ? 'true' : undefined"
					data-test="reason-submit"
					@click="tolak"
				>
					<MobileSpinner v-if="isBusy" />
					{{ card.reject.confirmLabel }}
				</button>
			</div>
		</div>
	</BottomSheet>
</template>

<script setup>
import BottomSheet from "@/components/mobile/BottomSheet.vue"
import MobileIcon from "@/components/mobile/MobileIcon.vue"
import MobileSpinner from "@/components/mobile/MobileSpinner.vue"
import VideoDaftar from "@/components/sale/VideoDaftar.vue"
import { pesanDari } from "@/composables/approvalActions"
import { confirmAction } from "@/composables/useConfirm"
import { useBusy } from "@/composables/useBusy"
import { angka, rupiah, shortName, susut, useOpnameKanister } from "@/composables/useOpnameKanister"
import { approvalRincian } from "@/composables/approvalActions"
import { computed, ref, watch } from "vue"
import { alasanApproveNonaktif, decide } from "./approvalDecisions"
import { rincianLines, rp } from "./approvalCardModel"

// Detail of one approval on the phone: every field the desktop list shows, plus sticky
// Tolak / Setujui. The decision goes through approvalDecisions (same calls as the desktop lists).
const props = defineProps({
	modelValue: Boolean,
	card: { type: Object, default: null },
})
const emit = defineEmits(["update:modelValue", "done"])

const OPSI = [
	{ value: "Dikembalikan", label: __("Dikembalikan"), keterangan: __("Bagian keuangan mentransfer balik ke rekening pelanggan.") },
	{ value: "Dititip", label: __("Dititip"), keterangan: __("Jadi saldo pelanggan, dipakai lewat kredit customer saat belanja berikutnya.") },
]

const { busy, run } = useBusy()
const error = ref("")
const alasan = ref("")
const alasanOpen = ref(false)
const KARTU = {
	"": "border-[#ECEEF1] bg-white text-[#36414C]",
	emphasis: "border-[#B83A23] bg-[#B83A23] text-white",
	ok: "border-[#ECEEF1] bg-white text-[#36414C]",
	danger: "border-[#F4C7BC] bg-[#FDF1EE] text-[#36414C]",
}
const perlakuan = ref("")
const rincian = ref(null)
const loadingRincian = ref(false)

const ops = useOpnameKanister((event, payload) => {
	if (event === "done") finish(payload.message)
	else error.value = payload
})

const isBusy = computed(() => busy.value || Boolean(ops.acting.value))
const amountLabel = computed(() =>
	!props.card ? "" : props.card.amountText || (props.card.amount === null ? "" : rp(props.card.amount)),
)
const opnameAktif = computed(() => Boolean(props.card?.opname))
const sudahPeriksa = computed(() => opnameAktif.value && Boolean(ops.preview[props.card?.id]))

const sections = computed(() => {
	const list = props.card?.sections || []
	if (!props.card?.rincian || !rincian.value) return list.filter((s) => s.lines.length)
	// Loaded price lines (normal vs sold price) replace the short item preview
	return [{ title: __("Barang & harga"), lines: rincianLines(rincian.value) }]
})

const nonaktif = computed(() => {
	if (!props.card?.approve) return ""
	if (opnameAktif.value && sudahPeriksa.value) return ops.alasanSetujui(props.card.row)
	return alasanApproveNonaktif(props.card, perlakuan.value)
})
const approveLabel = computed(() =>
	opnameAktif.value && !sudahPeriksa.value ? __("Periksa") : props.card?.approve?.label || "",
)

watch(
	() => [props.modelValue, props.card?.id],
	([open]) => {
		error.value = ""
		alasan.value = ""
		perlakuan.value = ""
		alasanOpen.value = false
		rincian.value = null
		if (open && props.card?.rincian) muatRincian(props.card)
	},
	{ immediate: true },
)

async function muatRincian(card) {
	loadingRincian.value = true
	try {
		const data = await approvalRincian(card.id)
		if (props.card?.id === card.id) rincian.value = data?.items || []
	} catch (err) {
		// The short item preview stays; a failed detail must not block the decision.
		if (props.card?.id === card.id) error.value = pesanDari(err)
	} finally {
		loadingRincian.value = false
	}
}

function close() {
	emit("update:modelValue", false)
}

function onSheetToggle(value) {
	if (!value && isBusy.value) return
	emit("update:modelValue", value)
}

function finish(message) {
	alasanOpen.value = false
	emit("done", { message, id: props.card.id })
	emit("update:modelValue", false)
}

function bukaAlasan() {
	error.value = ""
	alasan.value = ""
	alasanOpen.value = true
}

async function setujui() {
	if (isBusy.value || nonaktif.value) return
	error.value = ""
	const card = props.card
	if (opnameAktif.value) {
		if (!sudahPeriksa.value) return ops.periksa(card.row)
		return ops.setujui(card.row)
	}
	if (card.confirmApprove) {
		const ok = await confirmAction(
			{
				title: card.confirmApprove.title,
				message: card.confirmApprove.message,
				confirmLabel: card.confirmApprove.label,
				cancelLabel: card.confirmApprove.cancelLabel || __("Tidak jadi"),
				danger: true,
			},
			card.confirmApprove.title,
		)
		if (!ok) return
	}
	await run(async () => {
		try {
			finish(await decide(card, "approve", { perlakuan: perlakuan.value }))
		} catch (err) {
			error.value = pesanDari(err)
		}
	})
}

async function tolak() {
	const card = props.card
	if (isBusy.value || !card?.reject) return
	if (card.reject.required && !alasan.value.trim()) return
	error.value = ""
	if (opnameAktif.value) {
		await ops.batalkan(card.row, alasan.value)
		return
	}
	await run(async () => {
		try {
			finish(await decide(card, "reject", { alasan: alasan.value }))
		} catch (err) {
			error.value = pesanDari(err)
		}
	})
}
</script>
