<template>
	<div class="flex flex-col gap-2" data-test="foto">
		<div class="text-sm font-medium text-gray-900">{{ judul }}</div>
		<div class="flex flex-wrap gap-2">
			<div
				v-for="(row, index) in foto"
				:key="row.key"
				class="relative h-20 w-20 overflow-hidden rounded-md border border-gray-200 bg-gray-50"
				:data-test="`foto-${index}`"
			>
				<img :src="row.preview" class="h-full w-full object-cover" :alt="__('Foto {0}', [index + 1])" />
				<div v-if="row.uploading" class="absolute inset-0 flex items-center justify-center bg-white/70 text-xs text-gray-600">
					{{ __("Mengunggah...") }}
				</div>
				<button
					v-else
					type="button"
					class="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 shadow"
					:aria-label="__('Hapus foto')"
					@click="hapus(row)"
				>
					<FeatherIcon name="x" class="h-3.5 w-3.5" />
				</button>
			</div>
			<label
				v-if="foto.length < maks"
				class="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-gray-300 text-xs text-gray-600 hover:border-blue-400"
			>
				<FeatherIcon name="camera" class="h-5 w-5" />
				{{ __("Tambah") }}
				<input type="file" accept="image/*" multiple class="hidden" data-test="input-foto" @change="pilih" />
			</label>
		</div>
	</div>
</template>

<script setup>
// Foto dokumentasi pengajuan (Tuang Tinta, Opname Kanister). Tanpa atribut `capture`:
// SPG boleh memotret langsung atau memilih dari galeri. Tiap foto langsung diunggah
// privat; nama File-nya dikirim bersama pengajuan dan dilampirkan oleh server.
import { FeatherIcon } from "frappe-ui";
import { reactive, watch } from "vue";

// Foto kamera HP bisa 5-10 MB: diperkecil dulu supaya cepat terunggah di jaringan toko.
const SISI_MAKS = 1600;

const props = defineProps({
	judul: { type: String, required: true },
	maks: { type: Number, required: true },
});
// Baris: { key, preview, name (nama File setelah terunggah), uploading }.
const foto = defineModel({ type: Array, default: () => [] });
const emit = defineEmits(["error"]);

// Pratinjau lokal dilepas saat baris hilang (dihapus, atau form dikosongkan induknya).
watch(foto, (baru, lama = []) => {
	for (const row of lama) if (!baru.includes(row)) URL.revokeObjectURL(row.preview);
});

function newKey() {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function kompres(file) {
	if (typeof createImageBitmap !== "function" || !file.type.startsWith("image/")) return file;
	try {
		const bitmap = await createImageBitmap(file);
		const skala = Math.min(1, SISI_MAKS / Math.max(bitmap.width, bitmap.height));
		if (skala === 1 && file.size < 1_500_000) return file;
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(bitmap.width * skala);
		canvas.height = Math.round(bitmap.height * skala);
		canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
		return blob ? new File([blob], `${file.name.replace(/\.\w+$/, "")}.jpg`, { type: "image/jpeg" }) : file;
	} catch {
		return file;
	}
}

async function unggah(file) {
	const form = new FormData();
	form.append("file", file, file.name);
	form.append("is_private", "1");
	const response = await fetch("/api/method/upload_file", {
		method: "POST",
		body: form,
		headers: { Accept: "application/json", "X-Frappe-CSRF-Token": window.csrf_token || "" },
	});
	const data = await response.json().catch(() => ({}));
	if (!response.ok || !data.message?.name) throw new Error(__("Foto gagal diunggah. Coba lagi."));
	return data.message.name;
}

function hapus(row) {
	foto.value = foto.value.filter((item) => item !== row);
}

async function pilih(event) {
	const files = Array.from(event.target.files || []).slice(0, props.maks - foto.value.length);
	event.target.value = "";
	const rows = files.map((file) =>
		reactive({ key: newKey(), preview: URL.createObjectURL(file), name: "", uploading: true, file })
	);
	foto.value = [...foto.value, ...rows];
	await Promise.all(
		rows.map(async (row) => {
			try {
				row.name = await unggah(await kompres(row.file));
			} catch (err) {
				hapus(row);
				emit("error", err?.message || String(err));
			} finally {
				row.uploading = false;
				row.file = null;
			}
		})
	);
}
</script>
