<template>
	<div class="overflow-hidden rounded-lg border border-gray-200" data-test="daftar-referensi-dobel">
		<div v-if="loading && !items.length" class="px-4 py-8 text-center text-sm text-gray-500">{{ __("Memuat...") }}</div>
		<div v-else-if="!items.length" class="px-4 py-8 text-center text-sm text-gray-500" data-test="kosong">
			{{ __("Tidak ada no. referensi dobel yang menunggu keputusan Anda.") }}
		</div>
		<ul v-else class="divide-y divide-gray-100">
			<li v-for="doc in items" :key="doc.name" class="flex flex-col gap-2 px-3 py-3" :data-test="`dobel-${doc.name}`">
				<div class="flex flex-wrap items-start gap-x-4 gap-y-1">
					<div class="min-w-[10rem] flex-1">
						<div class="font-semibold text-gray-900">
							{{ doc.customer_name }}
							<span class="ms-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-600">{{ doc.cabang }}</span>
						</div>
						<div class="text-xs text-gray-500">
							{{ doc.kasir }} · {{ waktu(doc.creation) }} · {{ (doc.dokumen || []).join(", ") }}
						</div>
					</div>
					<div class="text-end font-semibold text-gray-900">{{ uang(doc.total) }}</div>
				</div>
				<p class="text-sm text-gray-700" data-test="pesan">{{ doc.pesan }}</p>
				<p v-if="doc.catatan_kasir" class="text-xs text-gray-600" data-test="catatan-kasir">
					{{ __("Catatan kasir: {0}", [doc.catatan_kasir]) }}
				</p>
				<div v-if="tolak.name === doc.name" class="flex flex-col gap-2">
					<textarea
						v-model="tolak.alasan"
						data-test="alasan"
						rows="2"
						class="w-full rounded border border-gray-300 px-2 py-1 text-sm"
						:placeholder="__('Alasan penolakan (dibaca kasir, boleh diteruskan ke customer)')"
					/>
					<div class="flex justify-end gap-2">
						<Button variant="subtle" @click="tolak.name = ''">{{ __("Batal") }}</Button>
						<Button
							variant="solid"
							theme="red"
							data-test="konfirmasi-tolak"
							:loading="acting === doc.name"
							:disabled="!tolak.alasan.trim()"
							@click="putuskan(doc, 'tolak', tolak.alasan.trim())"
						>
							{{ __("Tolak Transfer") }}
						</Button>
					</div>
				</div>
				<div v-else class="flex flex-wrap items-center justify-end gap-3">
					<Button variant="subtle" data-test="tolak" @click="Object.assign(tolak, { name: doc.name, alasan: '' })">
						{{ __("Tolak") }}
					</Button>
					<Button
						variant="solid"
						theme="blue"
						data-test="setuju"
						:loading="acting === doc.name"
						@click="putuskan(doc, 'setuju', '')"
					>
						{{ __("Setujui") }}
					</Button>
				</div>
			</li>
		</ul>
	</div>
</template>

<script setup>
/**
 * Kotak Persetujuan: transfer yang no. referensinya sudah pernah dipakai
 * (nextend.referensi_dobel). Kepala Toko menyetujui supaya treasury bisa memutuskan, atau
 * menolak dengan alasan; transfer yang ditolak kembali ke kasir.
 */
import { call } from "@/utils/apiWrapper";
import { formatRupiah } from "@/utils/angkaId";
import { Button } from "frappe-ui";
import { reactive, ref } from "vue";

defineProps({ items: { type: Array, default: () => [] }, loading: Boolean });
const emit = defineEmits(["done", "error"]);

const acting = ref("");
const tolak = reactive({ name: "", alasan: "" });

const uang = formatRupiah;
const waktu = (value) =>
	value ? new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const pesanDari = (err) => err?.messages?.join("\n") || err?.message || String(err);

async function putuskan(doc, keputusan, alasan) {
	acting.value = doc.name;
	try {
		await call("nextend.referensi_dobel.putuskan", { name: doc.name, keputusan, alasan });
		tolak.name = "";
		emit("done", {
			message:
				keputusan === "setuju"
					? __("No. referensi disetujui. Treasury sekarang bisa memeriksa transfer {0}.", [doc.name])
					: __("Transfer {0} ditolak. Kasir akan diberi tahu alasannya.", [doc.name]),
		});
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		acting.value = "";
	}
}
</script>
