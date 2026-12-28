<template>
	<div class="flex flex-col gap-1 text-sm text-start" @focusout="onFocusOut">
		<input
			:value="modelValue"
			type="text"
			role="combobox"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			class="h-10 border border-gray-300 rounded px-2 m-input"
			:aria-label="label"
			:aria-expanded="open"
			aria-controls="warna-daftar"
			:aria-activedescendant="open && aktif >= 0 ? `warna-${aktif}` : undefined"
			:placeholder="__('Cari kode atau nama warna')"
			data-test="tinting-job"
			@input="onInput"
			@focus="onFocus"
			@keydown.down.prevent="pindah(1)"
			@keydown.up.prevent="pindah(-1)"
			@keydown.enter.prevent="pilih(daftar[aktif])"
			@keydown.esc="onEsc"
		/>
		<ul
			v-show="open"
			id="warna-daftar"
			ref="list"
			role="listbox"
			class="max-h-52 overflow-y-auto border border-gray-200 rounded divide-y divide-gray-100 bg-white"
			data-test="warna-daftar"
		>
			<li
				v-for="(nama, index) in daftar"
				:id="`warna-${index}`"
				:key="nama"
				role="option"
				:aria-selected="index === aktif"
				class="px-3 py-2.5 cursor-pointer break-words"
				:class="index === aktif ? 'bg-orange-50 text-gray-900 font-semibold' : 'text-gray-700'"
				data-test="warna-pilihan"
				@mousedown.prevent
				@click="pilih(nama)"
			>
				{{ nama }}
			</li>
			<li v-if="!daftar.length" class="px-3 py-2.5 text-gray-500" role="presentation">
				{{ memuat ? __("Mencari…") : __("Tidak ada warna yang cocok.") }}
			</li>
			<li v-else-if="adaLagi" class="px-3 py-2 text-xs text-gray-500" role="presentation">
				{{ __("Masih ada warna lain. Ketik lebih lengkap.") }}
			</li>
		</ul>
		<p v-if="diLuarDaftar" class="text-xs text-orange-700" role="status" data-test="warna-luar">
			{{
				__(
					"Warna ini tidak ada di daftar mesin. Boleh disimpan, tetapi nota mungkin perlu dipasangkan manual oleh kantor."
				)
			}}
		</p>
	</div>
</template>

<script setup>
import { call } from "@/utils/apiWrapper";
import { normalizeJob } from "@/utils/tintingJob";
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";

/**
 * Searchable list of the colours the tinting machine knows. Free text stays
 * allowed: a colour the list doesn't have yet only gets a warning.
 */
const props = defineProps({
	modelValue: { type: String, default: "" },
	label: { type: String, default: "" },
	itemCode: { type: String, required: true },
	warehouse: { type: String, required: true },
});
const emit = defineEmits(["update:modelValue"]);

const open = ref(false);
const memuat = ref(false);
const daftar = ref([]);
const adaLagi = ref(false);
const aktif = ref(-1);
const list = ref(null);
// Text the last answered search was for, and whether the list holds it
const diperiksa = ref(null);
let urutan = 0;
let timer = null;

const diLuarDaftar = computed(() => {
	const teks = normalizeJob(props.modelValue);
	// Not while matches are on screen: the SPG is still looking
	if (open.value && daftar.value.length) return false;
	return Boolean(teks) && diperiksa.value?.teks === teks && !diperiksa.value.ada;
});

async function cari(teks) {
	const nomor = ++urutan;
	memuat.value = true;
	try {
		const hasil = await call("nextend.tinting_import.api.cari_warna", {
			item_code: props.itemCode,
			warehouse: props.warehouse,
			cari: teks,
		});
		if (nomor !== urutan) return;
		daftar.value = hasil?.warna || [];
		adaLagi.value = Boolean(hasil?.ada_lagi);
		const dicari = normalizeJob(teks);
		diperiksa.value = {
			teks: dicari,
			ada: daftar.value.some((nama) => normalizeJob(nama) === dicari),
		};
		aktif.value = dicari && daftar.value.length ? 0 : -1;
	} catch {
		if (nomor !== urutan) return;
		// Offline: typing still works, without a list or a warning
		daftar.value = [];
		adaLagi.value = false;
		open.value = false;
	}
	memuat.value = false;
}

function jadwalkan(teks) {
	clearTimeout(timer);
	// An answer on its way is for an older text
	urutan += 1;
	memuat.value = true;
	daftar.value = [];
	aktif.value = -1;
	timer = setTimeout(() => cari(teks), 250);
}

function onInput(event) {
	open.value = true;
	emit("update:modelValue", event.target.value);
	jadwalkan(event.target.value);
}

function onFocus(event) {
	event.target.select();
	open.value = true;
	cari(props.modelValue);
}

function onFocusOut(event) {
	if (!event.currentTarget.contains(event.relatedTarget)) open.value = false;
}

function onEsc(event) {
	// The first Escape closes the list, not the whole dialog
	if (!open.value) return;
	event.preventDefault();
	event.stopPropagation();
	open.value = false;
}

async function pindah(arah) {
	if (!open.value) {
		open.value = true;
		return;
	}
	if (!daftar.value.length) return;
	aktif.value = (aktif.value + arah + daftar.value.length) % daftar.value.length;
	await nextTick();
	list.value?.querySelector(`#warna-${aktif.value}`)?.scrollIntoView?.({ block: "nearest" });
}

function pilih(nama) {
	if (!open.value || !nama) return;
	clearTimeout(timer);
	urutan += 1;
	memuat.value = false;
	diperiksa.value = { teks: normalizeJob(nama), ada: true };
	open.value = false;
	emit("update:modelValue", nama);
}

onMounted(() => {
	if (props.modelValue) cari(props.modelValue);
});
onBeforeUnmount(() => clearTimeout(timer));
</script>
