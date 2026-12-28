<template>
	<Dialog v-model="show" :options="{ title: __('Tinta'), size: 'lg' }">
		<template #body-content>
			<div v-if="item" class="flex flex-col gap-3">
				<div class="text-sm text-gray-700 text-start">
					<span class="font-bold">{{ item.item_name }}</span>
					<span class="text-gray-500"> · {{ item.warehouse }}</span>
				</div>

				<div v-if="hint?.daftar_warna" class="flex flex-col gap-1 text-sm text-start">
					<span class="font-medium text-gray-700">{{ hint.label }}</span>
					<WarnaPicker
						:model-value="job"
						:label="hint.label"
						:item-code="item.item_code"
						:warehouse="item.warehouse"
						@update:model-value="setJob"
					/>
				</div>
				<label v-else class="flex flex-col gap-1 text-sm text-start">
					<span class="font-medium text-gray-700">{{
						hint?.label || __("No. Job Mesin")
					}}</span>
					<input
						v-model="job"
						type="text"
						class="h-9 border border-gray-300 rounded px-2 m-input"
						:placeholder="hint?.contoh_no_job || ''"
						data-test="tinting-job"
						@input="error = ''"
					/>
					<span v-if="hint && !hint.pengait_unik" class="text-xs text-gray-500">
						{{
							__("Ketik {0} persis seperti di layar mesin.", [
								hint.label,
							])
						}}
					</span>
				</label>

				<label class="flex flex-col gap-1 text-sm text-start">
					<span class="font-medium text-gray-700">{{ __("Harga Jual") }}</span>
					<input
						:value="rate"
						type="text"
						inputmode="decimal"
						:readonly="!canEditRate"
						class="h-9 text-end font-semibold border border-gray-300 rounded px-2 m-input"
						:class="canEditRate ? 'bg-white' : 'bg-gray-100 cursor-not-allowed'"
						data-test="tinting-rate"
						@input="setRate"
					/>
					<span v-if="!canEditRate" class="text-xs text-gray-500">{{
						__("Harga jual item ini tidak bisa diubah (bukan item open price).")
					}}</span>
				</label>

				<label v-if="tintable" class="flex flex-col gap-1 text-sm text-start">
					<span class="font-medium text-gray-700">{{ __("HPP Tinta") }}</span>
					<input
						:value="hpp"
						type="text"
						inputmode="decimal"
						class="h-9 text-end font-semibold border border-gray-300 rounded px-2 m-input"
						data-test="tinting-hpp"
						@input="setHpp"
					/>
					<span class="text-xs text-gray-500">{{
						__(
							"Isi total HPP tinta untuk SEMUA kaleng di baris ini, dari layar mesin. Kalau jumlah kaleng di baris ini berubah, sesuaikan totalnya. HPP tidak menambah harga jual dan tidak dicetak di struk."
						)
					}}</span>
				</label>
				<p v-else class="text-sm text-gray-500 text-start" data-test="tinting-none">
					{{ __("No add on available for this item in this warehouse.") }}
				</p>

				<p v-if="error" class="text-xs text-red-600 text-start" data-test="tinting-error">
					{{ error }}
				</p>
			</div>
		</template>
		<template #actions>
			<div class="flex justify-between gap-2">
				<Button v-if="item?.tinting" variant="subtle" theme="red" @click="remove">
					{{ __("Hapus Tinta") }}
				</Button>
				<div class="flex gap-2 ms-auto">
					<Button variant="subtle" @click="show = false">{{ __("Cancel") }}</Button>
					<Button theme="blue" variant="solid" class="m-primary" @click="save">{{ __("Save") }}</Button>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import WarnaPicker from "@/components/sale/WarnaPicker.vue";
import { formatAmountInput, parseAmountInput } from "@/utils/amountInput";
import { call } from "@/utils/apiWrapper";
import { JENIS_TINTA, getAvailableAddons, isOpenPriceItem } from "@/utils/itemAddons";
import { matchesJobPattern, normalizeJob } from "@/utils/tintingJob";
import { Button, Dialog } from "frappe-ui";
import { computed, ref, watch } from "vue";

/**
 * Tinta of a tinted base: the machine's job number plus ONE total HPP tinta read
 * off the machine's screen (custom_hpp_tinta). The per tinta detail comes from
 * the machine's export and is compared per colorant in Desk after Match. The
 * base must have tinta offered in its warehouse (Item Add On Rule). The selling
 * price of an open price base is set here too, emitted as the second argument of
 * "save" (null = unchanged).
 */
const props = defineProps({
	modelValue: Boolean,
	item: { type: Object, default: null },
	// Cart lines, to refuse a job another line already carries
	lines: { type: Array, default: () => [] },
	currency: { type: String, default: "" },
});

const emit = defineEmits(["update:modelValue", "save"]);

const show = ref(props.modelValue);
const rate = ref("");
const job = ref("");
const hint = ref(null);
const error = ref("");
const hpp = ref("");
const tintable = ref(false);

watch(
	() => props.modelValue,
	(value) => {
		show.value = value;
		if (value) {
			loadRows();
			loadHint();
		}
	}
);
watch(show, (value) => emit("update:modelValue", value));

// Petunjuk apa yang diketik SPG (No. Job atau Kolom Pengait). Gagal memanggil
// tidak boleh memblokir dialog: label default tetap dipakai.
async function loadHint() {
	hint.value = null;
	const item = props.item;
	if (!item?.item_code || !item?.warehouse) return;
	try {
		hint.value = await call("nextend.tinting_import.api.job_hint", {
			item_code: item.item_code,
			warehouse: item.warehouse,
		});
	} catch {
		hint.value = null;
	}
}

// Same rule as EditItemDialog for an open price item: locked while a promotion applies
const canEditRate = computed(() => {
	const item = props.item;
	if (!item || item.is_free_item || !isOpenPriceItem(item.item_code)) return false;
	const rules = item.pricing_rules;
	return !(Array.isArray(rules) ? rules.length : String(rules || "").trim());
});

function setRate(event) {
	rate.value = formatAmountInput(event.target.value);
	event.target.value = rate.value;
}

function setJob(value) {
	job.value = value;
	error.value = "";
}

function setHpp(event) {
	hpp.value = formatAmountInput(event.target.value);
	event.target.value = hpp.value;
	error.value = "";
}

function loadRows() {
	error.value = "";
	rate.value = formatAmountInput(String(props.item?.rate ?? ""));
	const tinting = props.item?.tinting;
	job.value = tinting?.job || "";
	hpp.value = tinting?.hpp_tinta ? formatAmountInput(String(tinting.hpp_tinta)) : "";
	const available = getAvailableAddons(props.item, JENIS_TINTA);
	tintable.value = Boolean(available.items.length || available.groups.length);
}

/** Another line of the cart with this job, for a brand whose job number is unique. */
async function duplicateJobLine(code) {
	if (!hint.value?.pengait_unik) return null;
	const same = props.lines.filter(
		(line) =>
			line !== props.item &&
			!(line.line_id && line.line_id === props.item.line_id) &&
			normalizeJob(line.tinting?.job) === normalizeJob(code)
	);
	for (const line of same) {
		try {
			const other = await call("nextend.tinting_import.api.job_hint", {
				item_code: line.item_code,
				warehouse: line.warehouse,
			});
			// Two brands may number their jobs alike
			if (other?.brand === hint.value.brand) return line;
		} catch {
			// unknown brand: the server decides
		}
	}
	return null;
}

async function save() {
	const code = String(job.value || "").trim();
	const total = parseAmountInput(hpp.value);
	if (!tintable.value) {
		error.value = __("No add on available for this item in this warehouse.");
		return;
	}
	if (!code || !(total > 0)) {
		error.value = hint.value?.daftar_warna
			? __("Warna dan HPP tinta (lebih dari 0) wajib diisi.")
			: __("No. job mesin dan HPP tinta (lebih dari 0) wajib diisi.");
		return;
	}
	const name = props.item.item_name || props.item.item_code;
	if (!matchesJobPattern(code, hint.value?.pola_no_job)) {
		error.value = __(
			"{0}: no. job {1} tidak sesuai dengan format mesin. Contoh: {2}. Cek layar mesin lalu ketik ulang.",
			[name, code, hint.value.contoh_no_job || "-"]
		);
		return;
	}
	const newRate = parseAmountInput(rate.value);
	if (canEditRate.value && newRate <= 0) {
		error.value = __("Harga jual harus lebih dari 0.");
		return;
	}
	const rateChanged = canEditRate.value && newRate !== Number(props.item.rate);
	const other = await duplicateJobLine(code);
	if (other) {
		error.value = __(
			"{0}: no. job {1} sudah dipakai di baris {2} di keranjang ini. Kalau warnanya sama, tambah jumlah di baris itu; kalau beda, ketik no. job dari layar mesin.",
			[name, code, other.item_name || other.item_code]
		);
		return;
	}
	emit("save", { job: code, hpp_tinta: total }, rateChanged ? newRate : null);
	show.value = false;
}

function remove() {
	emit("save", null);
	show.value = false;
}
</script>
