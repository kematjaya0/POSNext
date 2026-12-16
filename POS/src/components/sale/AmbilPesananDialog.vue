<template>
	<Dialog v-model="show" :options="{ title: __('Sales Order Aktif'), size: '4xl' }">
		<template #body-content>
			<div class="flex flex-col gap-3 text-start">
				<p class="text-xs text-gray-600">
					{{
						__(
							"Pilih Sales Order dari daftar, atau ketik/pindai kode grupnya. Isi qty yang dikirim sekarang; sisanya bisa dikirim lain kali. Uang muka dikurangi otomatis."
						)
					}}
				</p>

				<!-- Selesai -->
				<div
					v-if="hasil"
					class="rounded-lg bg-green-50 border border-green-200 p-3 flex flex-col gap-2"
				>
					<div class="text-sm font-semibold text-green-800">
						{{ __("Nota untuk grup {0} sudah dibuat.", [hasil.kode_grup]) }}
					</div>
					<div v-if="Number(hasil.change_amount) > 0" class="text-sm text-green-800">
						{{ __("Kembalian {0}", [formatCurrency(hasil.change_amount)]) }}
					</div>
					<div v-if="hasil.terakhir" class="text-sm text-green-800">
						{{ __("Semua barang pesanan sudah dikirim.") }}
					</div>
					<div v-for="row in hasil.dilunasi || []" :key="row.name" class="text-xs text-green-800">
						{{ __("Nota {0} dilunasi {1}", [row.name, formatCurrency(row.amount)]) }}
					</div>
					<div class="flex flex-wrap gap-2">
						<Button
							v-for="invoice in hasil.invoices"
							:key="invoice.name"
							variant="subtle"
							@click="emit('print-invoice', invoice.name)"
						>
							{{ __("Cetak {0}", [invoice.name]) }}
						</Button>
						<Button variant="solid" @click="kembaliSetelahBayar">{{
							__("Sales Order lain")
						}}</Button>
					</div>
				</div>

				<template v-else>
					<!-- Kode grup -->
					<div class="flex flex-col gap-1">
						<label class="text-xs font-semibold text-gray-700" for="ap-kode">
							{{ __("Kode grup pesanan") }}
						</label>
						<div class="flex gap-2">
							<input
								id="ap-kode"
								v-model="kode"
								type="text"
								class="h-10 flex-1 text-sm border border-gray-300 rounded px-3 font-mono"
								:placeholder="__('Contoh: SOG5-ABC123')"
								:disabled="loading"
								@keyup.enter="cari"
							/>
							<Button
								variant="solid"
								:loading="loading"
								:disabled="!kode.trim() || loading"
								@click="cari"
							>
								{{ __("Cari") }}
							</Button>
						</div>
						<p
							v-if="error"
							class="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5"
						>
							{{ error }}
						</p>
					</div>

					<!-- Sales Order aktif cabang ini: klik untuk ditagih jadi nota -->
					<section v-if="!grup" class="flex flex-col gap-2">
						<div class="flex items-center justify-between gap-2">
							<h3 class="text-sm font-semibold text-gray-800">
								{{ __("Sales Order aktif cabang ini") }}
							</h3>
							<Button variant="subtle" :loading="loadingDaftar" @click="muatDaftar">
								{{ __("Muat ulang") }}
							</Button>
						</div>
						<p v-if="errorDaftar" class="text-xs text-red-700">{{ errorDaftar }}</p>
						<p
							v-else-if="!loadingDaftar && !daftarTampil.length"
							class="text-xs text-gray-500"
						>
							{{ __("Tidak ada Sales Order aktif.") }}
						</p>
						<div v-else class="max-h-80 overflow-y-auto rounded-lg border border-gray-200">
							<table class="w-full text-xs">
								<thead class="sticky top-0 bg-gray-50 text-gray-500">
									<tr>
										<th class="text-start px-2 py-1.5">{{ __("Kode grup") }}</th>
										<th class="text-start px-2 py-1.5">{{ __("Customer") }}</th>
										<th class="text-start px-2 py-1.5">{{ __("Tgl kirim") }}</th>
										<th class="text-end px-2 py-1.5">{{ __("Total") }}</th>
										<th class="text-end px-2 py-1.5">{{ __("Sisa") }}</th>
									</tr>
								</thead>
								<tbody>
									<tr
										v-for="row in daftarTampil"
										:key="row.kode_grup"
										class="border-t border-gray-100 cursor-pointer hover:bg-indigo-50"
										tabindex="0"
										@click="pilih(row)"
										@keyup.enter="pilih(row)"
									>
										<td class="px-2 py-2">
											<div class="font-mono font-semibold">
												{{ row.kode_grup }}
												<span
													v-if="row.perlu_cek"
													data-test="badge-perlu-cek"
													class="ms-1 rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800"
													>{{ __("Perlu Dicek") }}</span
												>
												<span
													v-if="row.status_tutup"
													data-test="badge-tutup"
													class="ms-1 rounded-full bg-red-100 px-1.5 text-[10px] font-bold text-red-800"
													>{{ __("Ditutup: {0}", [__(row.status_tutup)]) }}</span
												>
											</div>
											<div class="text-[11px] text-gray-500">
												{{ row.orders.map((o) => o.name).join(" + ") }}
											</div>
										</td>
										<td class="px-2 py-2">{{ row.customer_name }}</td>
										<td class="px-2 py-2">{{ row.delivery_date || "-" }}</td>
										<td class="px-2 py-2 text-end">{{ formatCurrency(row.total) }}</td>
										<td class="px-2 py-2 text-end font-semibold">
											{{ formatCurrency(row.sisa) }}
										</td>
									</tr>
								</tbody>
							</table>
						</div>
					</section>

					<!-- Pesanan dalam grup -->
					<template v-if="grup">
						<button
							type="button"
							class="self-start text-xs text-indigo-700 hover:underline"
							@click="kembali"
						>
							&larr; {{ __("Kembali ke daftar Sales Order") }}
						</button>
						<div
							class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600 rounded bg-gray-50 border border-gray-200 px-3 py-2"
						>
							<span
								>{{ __("Customer") }}:
								<b class="text-gray-900">{{ customer }}</b></span
							>
							<SpgFakturStatus :faktur="grup.faktur" />
							<span
								>{{ __("Sisa tagihan pesanan") }}:
								<b class="text-gray-900">{{ formatCurrency(totalSisa) }}</b></span
							>
							<span
								class="font-semibold"
								:class="grup.is_cicilan ? 'text-blue-700' : 'text-gray-700'"
								>{{
									grup.is_cicilan
										? __("Customer boleh cicil")
										: __("Customer ini tidak diperbolehkan cicil")
								}}</span
							>
							<span
								>{{ __("Sudah uang muka") }}:
								<b class="text-gray-900">{{
									formatCurrency(totalUangMuka)
								}}</b></span
							>
						</div>

						<!-- SO from the offline queue that no longer matched on sync (nextend Perlu Dicek) -->
						<div
							v-if="grup.perlu_cek"
							data-test="perlu-cek"
							class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex flex-col gap-1"
						>
							<div class="font-semibold">{{ __("Perlu Dicek") }}</div>
							<p class="whitespace-pre-line">{{ grup.catatan_cek }}</p>
							<div v-if="grup.boleh_tandai_cek">
								<Button variant="subtle" :loading="menandai" @click="tandaiDicek">
									{{ __("Sudah dicek") }}
								</Button>
							</div>
							<p v-else>
								{{ __("Kepala Toko atau wakilnya yang memeriksa dan menandai pesanan ini sudah dicek.") }}
							</p>
						</div>

						<!-- Close the order and refund the unused down payment (nextend.penjualan_grup.tutup) -->
						<div
							v-if="grup.dibekukan"
							data-test="tutup-beku"
							class="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 flex flex-col gap-2"
						>
							<div class="font-semibold">{{ __(grup.status_tutup) }}</div>
							<p>{{ grup.pesan_beku }}</p>
							<template v-if="grup.boleh_putuskan_tutup">
								<PilihanDana
									v-if="grup.sisa_uang_muka > 0"
									v-model="perlakuanTutup"
									:nominal="formatCurrency(grup.sisa_uang_muka)"
									name="dana-tutup"
								/>
								<textarea
									v-model="alasanTolak"
									data-test="alasan-tolak"
									rows="2"
									class="w-full text-sm border border-gray-300 rounded px-2 py-1.5 bg-white"
									:placeholder="__('Alasan menolak (wajib bila ditolak)')"
								/>
								<p v-if="alasanSetujuiNonaktif" class="text-amber-800" data-test="alasan-setujui">
									{{ alasanSetujuiNonaktif }}
								</p>
								<div class="flex gap-2">
									<Button
										variant="solid"
										data-test="setujui-tutup"
										:loading="memutuskan"
										:disabled="Boolean(alasanSetujuiNonaktif)"
										@click="putuskanTutup('setujui')"
									>
										{{ __("Setujui Tutup") }}
									</Button>
									<Button
										variant="subtle"
										:loading="memutuskan"
										:disabled="!alasanTolak.trim()"
										@click="putuskanTutup('tolak')"
									>
										{{ __("Tolak") }}
									</Button>
								</div>
							</template>
							<p v-else-if="grup.status_tutup === 'Menunggu Persetujuan'">
								{{
									__(
										"Menunggu keputusan Kepala Toko atau wakilnya (pengajuan Kepala Toko diputuskan Owner)."
									)
								}}
							</p>
							<p v-else>
								{{ __("Sudah disetujui. Finance akan mentransfer sisa uang muka ke customer.") }}
							</p>
						</div>
						<div
							v-else-if="grup.status_tutup === 'Ditolak'"
							data-test="tutup-ditolak"
							class="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700"
						>
							{{ __("Pengajuan tutup terakhir ditolak: {0}", [grup.alasan_tolak_tutup || "-"]) }}
						</div>
						<div
							v-if="formTutup && !grup.dibekukan"
							data-test="form-tutup"
							class="rounded-lg border border-red-200 p-3 flex flex-col gap-2 text-xs"
						>
							<p class="text-gray-700">
								{{
									__(
										"Seluruh sisa pesanan grup ini ditutup. Sisa uang muka tiap SO dikembalikan ke customer lewat transfer setelah disetujui. Selama menunggu, pesanan tidak bisa dikirim atau ditambah DP."
									)
								}}
							</p>
							<textarea
								v-model="alasanTutup"
								data-test="alasan-tutup"
								rows="2"
								class="w-full text-sm border border-gray-300 rounded px-2 py-1.5"
								:placeholder="__('Alasan tutup pesanan (wajib)')"
							/>
							<div class="flex gap-2">
								<Button
									variant="solid"
									:loading="mengajukan"
									:disabled="!alasanTutup.trim()"
									@click="ajukanTutup"
								>
									{{ __("Ajukan Tutup") }}
								</Button>
								<Button variant="subtle" @click="formTutup = false">{{ __("Batal") }}</Button>
							</div>
						</div>

						<section
							v-for="order in grup.orders"
							:key="order.name"
							class="rounded-lg border border-gray-200 p-3 flex flex-col gap-2"
						>
							<div class="flex flex-wrap items-center justify-between gap-2">
								<div class="flex flex-wrap items-center gap-2">
									<span class="font-mono text-sm font-semibold">{{
										order.name
									}}</span>
									<span
										class="text-[11px] font-bold rounded-full px-2 bg-gray-100 text-gray-700"
										>{{ order.company }}</span
									>
								</div>
								<span class="text-sm font-semibold">
									{{ __("Sisa {0}", [formatCurrency(order.sisa)]) }}
								</span>
							</div>
							<table class="w-full text-xs">
								<thead class="text-gray-500 border-b border-gray-200">
									<tr>
										<th class="text-start py-1">{{ __("Barang") }}</th>
										<th class="text-end py-1">{{ __("Sisa") }}</th>
										<th class="text-end py-1">{{ __("Harga") }}</th>
										<th class="text-end py-1">{{ __("Kirim") }}</th>
									</tr>
								</thead>
								<tbody>
									<tr
										v-for="item in order.items"
										:key="item.so_detail"
										class="border-b border-gray-100 last:border-0"
									>
										<td class="py-1">
											{{ item.item_name || item.item_code }}
										</td>
										<td class="text-end py-1">{{ item.sisa_qty }}</td>
										<td class="text-end py-1">
											{{ formatCurrency(item.rate) }}
										</td>
										<td class="text-end py-1">
											<input
												:data-test="`kirim-${item.so_detail}`"
												type="number"
												min="0"
												:max="item.sisa_qty"
												step="any"
												inputmode="decimal"
												class="h-8 w-20 text-sm text-end border rounded px-2"
												:class="qtyError(item) ? 'border-red-400' : 'border-gray-300'"
												:value="kirimQty[item.so_detail]"
												:disabled="saving"
												@input="setQty(item, $event.target.value)"
											/>
											<div v-if="qtyError(item)" class="text-[11px] text-red-600">
												{{ qtyError(item) }}
											</div>
										</td>
									</tr>
								</tbody>
							</table>
							<p class="text-[11px] text-gray-500">
								{{
									__("Total {0} · uang muka {1}", [
										formatCurrency(order.total),
										formatCurrency(order.uang_muka),
									])
								}}
							</p>
						</section>

						<!-- Diambil di toko atau dikirim sopir -->
						<section class="rounded-lg border border-gray-200 p-3 flex flex-col gap-2">
							<div class="flex gap-2">
								<Button :variant="dikirim ? 'subtle' : 'solid'" @click="dikirim = false">
									{{ __("Diambil") }}
								</Button>
								<Button :variant="dikirim ? 'solid' : 'subtle'" @click="dikirim = true">
									{{ __("Dikirim") }}
								</Button>
							</div>
							<template v-if="dikirim">
								<textarea
									v-model="alamat"
									data-test="kirim-alamat"
									rows="2"
									class="w-full text-sm border border-gray-300 rounded px-2 py-1.5"
									:placeholder="__('Alamat kirim')"
								/>
								<p v-if="!alamat.trim()" class="text-xs text-red-600">
									{{ __("Isi alamat kirim.") }}
								</p>
								<input
									v-model="catatan"
									type="text"
									class="h-9 w-full text-sm border border-gray-300 rounded px-2"
									:placeholder="__('Catatan untuk sopir (opsional)')"
								/>
								<label class="flex items-center gap-2 text-sm">
									<input v-model="bayarDiTempat" data-test="kirim-cod" type="checkbox" />
									{{ __("Bayar di Tempat (sopir menagih)") }}
								</label>
							</template>
						</section>

						<!-- Tagihan pengiriman ini, dari server (PPN dan uang muka sudah dihitung) -->
						<section
							v-if="pratinjau"
							class="rounded-lg border border-blue-200 bg-blue-50 p-3 flex flex-col gap-1 text-xs"
						>
							<div
								v-if="pratinjau.terakhir"
								data-test="kirim-terakhir"
								class="self-start rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white"
							>
								{{ __("Pengiriman terakhir - wajib lunas") }}
							</div>
							<div class="flex justify-between">
								<span>{{ __("Tagihan pengiriman ini") }}</span>
								<b>{{ formatCurrency(pratinjau.tagihan_baru) }}</b>
							</div>
							<div v-if="Number(pratinjau.tagihan_nota_lama) > 0" class="flex justify-between">
								<span>{{ __("Sisa nota pengiriman sebelumnya") }}</span>
								<b>{{ formatCurrency(pratinjau.tagihan_nota_lama) }}</b>
							</div>
							<div class="flex justify-between text-sm">
								<span>{{ __("Total ditagih") }}</span>
								<b>{{ formatCurrency(pratinjau.total_tagihan) }}</b>
							</div>
							<div class="flex justify-between">
								<span>{{ __("Minimal bayar") }}</span>
								<b>{{ formatCurrency(pratinjau.minimal_bayar) }}</b>
							</div>
							<p data-test="kirim-alasan" class="text-blue-900">{{ pratinjau.alasan }}</p>
						</section>
						<p v-if="blockReason" data-test="kirim-blok" class="text-xs font-medium text-red-600">
							{{ blockReason }}
						</p>

						<p v-if="!ruangDp && !grup.dibekukan" class="text-xs text-gray-500">
							{{ __("Tidak ada sisa pesanan yang belum dikirim untuk diberi DP.") }}
						</p>
						<div class="flex flex-wrap gap-2">
							<Button
								variant="subtle"
								size="lg"
								:disabled="saving || !ruangDp || grup.dibekukan"
								@click="showTambahDp = true"
							>
								{{ __("Tambah DP") }}
							</Button>
							<Button
								v-if="!grup.dibekukan && !formTutup"
								variant="subtle"
								size="lg"
								:disabled="saving"
								@click="formTutup = true"
							>
								{{ __("Tutup Pesanan") }}
							</Button>
							<Button
								v-if="bolehTanpaBayar"
								variant="subtle"
								size="lg"
								:loading="saving"
								:disabled="Boolean(blockReason)"
								@click="kirimTanpaBayar"
							>
								{{ __("Kirim tanpa bayar") }}
							</Button>
							<!-- Always through the checkout popup, even when the down payment covers it (2026-11-28) -->
							<Button
								variant="solid"
								size="lg"
								:loading="saving"
								:disabled="Boolean(blockReason)"
								@click="showPayment = true"
							>
								{{ pratinjau && totalTagihan <= 0 ? __("Checkout") : __("Bayar") }}
							</Button>
						</div>
					</template>
				</template>
			</div>
		</template>
	</Dialog>

	<!-- Dialog bayar POS yang sama dipakai untuk melunasi sisa pesanan grup. -->
	<PaymentDialog
		v-model="showPayment"
		:grand-total="totalTagihan"
		:subtotal="totalTagihan"
		:pos-profile="posProfile"
		:currency="currency"
		:customer="customer"
		:order-faktur="grup?.faktur"
		:company="firstCompany"
		:items="paymentItems"
		:target-doctype="'Sales Invoice'"
		allow-doctype-switch
		locked-doctype="Sales Invoice"
		:prepaid-amount="uangMukaKirim"
		:order-total="uangMukaKirim + totalTagihan"
		:allow-partial-payment="Number(pratinjau?.minimal_bayar || 0) < totalTagihan"
		single-mode-of-payment
		:allow-credit-sale="false"
		:allow-delivery="false"
		:allow-customer-credit-payment="false"
		:allow-write-off="false"
		@payment-completed="bayar"
	/>

	<TambahDpDialog
		v-model="showTambahDp"
		:grup="grup"
		:pos-profile="posProfile"
		:currency="currency"
		@saved="cari"
		@menunggu="(result) => emit('menunggu', result)"
	/>
</template>

<script setup>
import { call } from "@/utils/apiWrapper";
import { formatCurrency as formatCurrencyUtil } from "@/utils/currency";
import { useToast } from "@/composables/useToast";
import { Button, Dialog } from "frappe-ui";
import { computed, ref, watch } from "vue";
import PaymentDialog from "@/components/sale/PaymentDialog.vue";
import SpgFakturStatus from "@/components/sale/SpgFakturStatus.vue";
import TambahDpDialog from "@/components/sale/TambahDpDialog.vue";
import PilihanDana from "@/components/sale/PilihanDana.vue";

const METHOD = "nextend.penjualan_grup.api";

const props = defineProps({
	modelValue: Boolean,
	posProfile: { type: String, default: "" },
	currency: { type: String, default: "IDR" },
	// Open straight on this group (SO Siap Kirim -> Kirim).
	initialKode: { type: String, default: "" },
});
const emit = defineEmits(["update:modelValue", "print-invoice", "menunggu"]);
const show = computed({
	get: () => props.modelValue,
	set: (v) => emit("update:modelValue", v),
});
const { showError, showSuccess } = useToast();

const kode = ref("");
const grup = ref(null);
const hasil = ref(null);
const error = ref("");
const loading = ref(false);
const saving = ref(false);
const showPayment = ref(false);
const showTambahDp = ref(false);
const menandai = ref(false);
// Close the order and refund the unused down payment (nextend tutup)
const formTutup = ref(false);
const alasanTutup = ref("");
// Sisa uang muka: dikembalikan atau dititip, wajib dipilih penyetuju (nextend.dana_batal).
const perlakuanTutup = ref("");
const alasanSetujuiNonaktif = computed(() =>
	grup.value?.sisa_uang_muka > 0 && !perlakuanTutup.value
		? __("Pilih dulu sisa uang muka dikembalikan atau dititip.")
		: ""
);
const mengajukan = ref(false);
const alasanTolak = ref("");
const memutuskan = ref(false);
// This delivery: qty per Sales Order row, picked up or delivered (nextend pengiriman)
const kirimQty = ref({});
const dikirim = ref(false);
const alamat = ref("");
const catatan = ref("");
const bayarDiTempat = ref(false);
const pratinjau = ref(null);
const errorPratinjau = ref("");
const daftar = ref([]);
const loadingDaftar = ref(false);
const errorDaftar = ref("");
// The code box also filters the list, so a partial code or name narrows it down.
const daftarTampil = computed(() => {
	const q = kode.value.trim().toLowerCase();
	if (!q) return daftar.value;
	return daftar.value.filter((row) =>
		[row.kode_grup, row.customer_name, ...row.orders.map((o) => o.name)].some((v) =>
			String(v || "").toLowerCase().includes(q)
		)
	);
});

const formatCurrency = (value) => formatCurrencyUtil(Number(value || 0), props.currency);
const orders = computed(() => grup.value?.orders || []);
const customer = computed(() => orders.value[0]?.customer || null);
const firstCompany = computed(() => orders.value[0]?.company || "");
const totalSisa = computed(
	() =>
		grup.value?.sisa_tagihan ??
		orders.value.reduce((sum, order) => sum + Number(order.sisa || 0), 0)
);
const allItems = computed(() => orders.value.flatMap((order) => order.items));
// Undelivered goods not yet covered by a down payment (nextend ruang_dp)
const ruangDp = computed(() =>
	orders.value.reduce((sum, order) => sum + Number(order.ruang_dp || 0), 0)
);
const pilihan = computed(() =>
	Object.fromEntries(
		allItems.value
			.filter((item) => Number(kirimQty.value[item.so_detail]) > 0)
			.map((item) => [item.so_detail, Number(kirimQty.value[item.so_detail])])
	)
);
const pengirimanPayload = computed(() =>
	dikirim.value
		? {
				dikirim: 1,
				bayar_di_tempat: bayarDiTempat.value ? 1 : 0,
				alamat: alamat.value.trim(),
				catatan: catatan.value.trim(),
			}
		: null
);
const totalTagihan = computed(() => Number(pratinjau.value?.total_tagihan || 0));
const uangMukaKirim = computed(() =>
	(pratinjau.value?.notas || []).reduce((sum, nota) => sum + Number(nota.uang_muka || 0), 0)
);
// Nothing to pay now although something is owed: customer cicil or Bayar di Tempat
const bolehTanpaBayar = computed(
	() =>
		Boolean(pratinjau.value) &&
		totalTagihan.value > 0 &&
		Number(pratinjau.value.minimal_bayar || 0) <= 0
);
// Why this delivery cannot be saved yet, said next to the buttons (plan 2026-11-29 D17)
const blockReason = computed(() => {
	if (grup.value?.dibekukan) return grup.value.pesan_beku;
	if (allItems.value.some((item) => qtyError(item)))
		return __("Perbaiki qty kirim yang melebihi sisa.");
	if (!Object.keys(pilihan.value).length) return __("Isi qty barang yang dikirim.");
	if (dikirim.value && !alamat.value.trim()) return __("Isi alamat kirim.");
	if (errorPratinjau.value) return errorPratinjau.value;
	if (!pratinjau.value) return __("Menghitung tagihan...");
	return "";
});
const totalUangMuka = computed(() =>
	orders.value.reduce((sum, order) => sum + Number(order.uang_muka || 0), 0)
);
const paymentItems = computed(() =>
	orders.value.flatMap((order) =>
		order.items.map((item) => ({
			item_code: item.item_code,
			item_name: item.item_name,
			qty: item.sisa_qty,
			rate: item.rate,
			warehouse: item.warehouse,
		}))
	)
);

watch(show, (open) => {
	if (!open) return;
	reset();
	if (props.initialKode) {
		kode.value = props.initialKode;
		cari();
		return;
	}
	muatDaftar();
});

async function muatDaftar() {
	if (!props.posProfile || loadingDaftar.value) return;
	loadingDaftar.value = true;
	errorDaftar.value = "";
	try {
		daftar.value =
			(await call(`${METHOD}.daftar_pesanan_aktif`, { pos_profile: props.posProfile })) || [];
	} catch (err) {
		daftar.value = [];
		errorDaftar.value = err.message || __("Daftar Sales Order tidak dapat dimuat.");
	} finally {
		loadingDaftar.value = false;
	}
}

function pilih(row) {
	kode.value = row.kode_grup;
	cari();
}

function kembaliSetelahBayar() {
	reset();
	muatDaftar();
}

function kembali() {
	grup.value = null;
	error.value = "";
	kode.value = "";
	muatDaftar();
}

function reset() {
	kode.value = "";
	grup.value = null;
	hasil.value = null;
	error.value = "";
	loading.value = false;
	saving.value = false;
	showPayment.value = false;
	resetKirim();
}

function resetKirim() {
	formTutup.value = false;
	alasanTutup.value = "";
	alasanTolak.value = "";
	perlakuanTutup.value = "";
	kirimQty.value = Object.fromEntries(allItems.value.map((item) => [item.so_detail, item.sisa_qty]));
	dikirim.value = false;
	alamat.value = "";
	catatan.value = "";
	bayarDiTempat.value = false;
	pratinjau.value = null;
	errorPratinjau.value = "";
}

function qtyError(item) {
	const qty = Number(kirimQty.value[item.so_detail] || 0);
	if (qty < 0) return __("Tidak boleh minus");
	if (qty > Number(item.sisa_qty)) return __("Melebihi sisa {0}", [item.sisa_qty]);
	return "";
}

function setQty(item, value) {
	kirimQty.value = { ...kirimQty.value, [item.so_detail]: value === "" ? 0 : Number(value) };
}

// Ask the server what this delivery bills whenever the qty or the delivery changes
let pratinjauTimer = null;
let pratinjauToken = 0;
watch(
	() =>
		JSON.stringify([
			grup.value?.kode_grup,
			pilihan.value,
			dikirim.value,
			bayarDiTempat.value,
		]),
	() => {
		clearTimeout(pratinjauTimer);
		pratinjau.value = null;
		errorPratinjau.value = "";
		if (!grup.value || grup.value.dibekukan || !Object.keys(pilihan.value).length) return;
		if (allItems.value.some((item) => qtyError(item))) return;
		const token = ++pratinjauToken;
		pratinjauTimer = setTimeout(async () => {
			try {
				const result = await call(`${METHOD}.pratinjau_pengiriman`, {
					kode_grup: grup.value.kode_grup,
					qty: JSON.stringify(pilihan.value),
					pengiriman: pengirimanPayload.value
						? JSON.stringify(pengirimanPayload.value)
						: null,
					pos_profile: props.posProfile,
				});
				if (token === pratinjauToken) pratinjau.value = result;
			} catch (err) {
				if (token === pratinjauToken)
					errorPratinjau.value =
						err.message || __("Tagihan pengiriman tidak dapat dihitung.");
			}
		}, 300);
	}
);

async function cari() {
	const kodeGrup = kode.value.trim();
	if (!kodeGrup || loading.value) return;
	loading.value = true;
	error.value = "";
	grup.value = null;
	try {
		grup.value = await call(`${METHOD}.get_pesanan_grup`, { kode_grup: kodeGrup });
		resetKirim();
	} catch (err) {
		error.value = err.message || __("Kode grup tidak ditemukan.");
		showError(error.value);
	} finally {
		loading.value = false;
	}
}

async function bayar(paymentData) {
	if (!grup.value || saving.value) return;
	const payments = (paymentData?.payments || []).filter((row) => Number(row.amount) > 0);
	const dibayar =
		payments.reduce((sum, row) => sum + Number(row.amount || 0), 0) -
		Number(paymentData?.change_amount || 0);
	const minimal = Number(pratinjau.value?.minimal_bayar || 0);
	if (dibayar + 0.005 < minimal) {
		error.value = __("Minimal bayar {0}. {1}", [
			formatCurrency(minimal),
			pratinjau.value?.alasan || "",
		]);
		showError(error.value);
		return;
	}
	await simpan(payments, paymentData?.transfer || null);
}

async function tandaiDicek() {
	if (!grup.value || menandai.value) return;
	menandai.value = true;
	try {
		await call(`${METHOD}.tandai_sudah_dicek`, { kode_grup: grup.value.kode_grup });
		showSuccess(__("Pesanan {0} ditandai sudah dicek.", [grup.value.kode_grup]));
		await cari();
	} catch (err) {
		showError(err.message || __("Pesanan gagal ditandai."));
	} finally {
		menandai.value = false;
	}
}

async function ajukanTutup() {
	if (!grup.value || mengajukan.value || !alasanTutup.value.trim()) return;
	mengajukan.value = true;
	try {
		await call("nextend.penjualan_grup.tutup.ajukan_tutup", {
			kode_grup: grup.value.kode_grup,
			alasan: alasanTutup.value.trim(),
			pos_profile: props.posProfile,
		});
		showSuccess(__("Pengajuan tutup pesanan {0} terkirim.", [grup.value.kode_grup]));
		await cari();
	} catch (err) {
		showError(err.message || __("Pengajuan tutup pesanan gagal."));
	} finally {
		mengajukan.value = false;
	}
}

async function putuskanTutup(aksi) {
	if (!grup.value || memutuskan.value) return;
	const tolak = aksi === "tolak";
	if (tolak && !alasanTolak.value.trim()) return;
	memutuskan.value = true;
	const kodeGrup = grup.value.kode_grup;
	try {
		if (tolak) {
			await call("nextend.penjualan_grup.tutup.tolak_tutup", {
				kode_grup: kodeGrup,
				alasan: alasanTolak.value.trim(),
			});
			showSuccess(__("Pengajuan tutup pesanan {0} ditolak.", [kodeGrup]));
			await cari();
		} else {
			await call("nextend.penjualan_grup.tutup.setujui_tutup", {
				kode_grup: kodeGrup,
				perlakuan: perlakuanTutup.value || null,
			});
			showSuccess(
				perlakuanTutup.value === "Dititip"
					? __("Tutup pesanan {0} disetujui. Sisa uang muka dititip sebagai saldo customer.", [kodeGrup])
					: __("Tutup pesanan {0} disetujui.", [kodeGrup])
			);
			kembali();
		}
	} catch (err) {
		showError(err.message || __("Keputusan tutup pesanan gagal disimpan."));
	} finally {
		memutuskan.value = false;
	}
}

function kirimTanpaBayar() {
	return simpan([]);
}

async function simpan(payments, transfer = null) {
	if (!grup.value || saving.value) return;
	saving.value = true;
	error.value = "";
	try {
		hasil.value = await call(`${METHOD}.buat_nota_dari_grup`, {
			kode_grup: grup.value.kode_grup,
			payments,
			pos_profile: props.posProfile,
			qty: JSON.stringify(pilihan.value),
			pengiriman: pengirimanPayload.value ? JSON.stringify(pengirimanPayload.value) : null,
			transfer: transfer ? JSON.stringify(transfer) : null,
		});
		showPayment.value = false;
		if (hasil.value?.status === "menunggu_cek") {
			// Paid by transfer: the nota waits for treasury like a held sale (nextend cek_bayar).
			const result = hasil.value;
			hasil.value = null;
			emit("menunggu", result);
			return;
		}
		showSuccess(__("Nota pengiriman tersimpan."));
	} catch (err) {
		error.value = err.message || __("Nota pengiriman gagal dibuat.");
		showError(error.value);
	} finally {
		saving.value = false;
	}
}
</script>
