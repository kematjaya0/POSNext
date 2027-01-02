<template>
	<Dialog v-model="show" :options="{ title: __('Sales Order'), size: '4xl' }">
		<template #body-content>
			<div class="flex flex-col gap-4 text-start text-gray-900">
				<p v-if="tab === 'siap' || grup" class="text-sm leading-relaxed text-gray-600">
					{{
						tanpaBayar ? __("Pilih Sales Order untuk melihat isinya. Pengiriman dan pembayaran dibuat kasir.") : __(
							"Pilih Sales Order dari daftar, atau ketik/pindai kode grupnya. Isi qty yang dikirim sekarang; sisanya bisa dikirim lain kali. Uang muka dikurangi otomatis."
						)
					}}
				</p>

				<!-- A Kepala Toko's Sales Order was just paid -->
				<div
					v-if="draftLunas"
					data-test="draft-lunas"
					class="rounded-xl bg-green-50 border border-green-200 p-4 flex flex-col gap-3"
				>
					<div class="text-base font-semibold text-green-900">
						{{ __("Sales Order {0} sudah dibayar.", [draftLunas.kode_grup]) }}
					</div>
					<dl class="flex flex-col gap-1 text-sm text-green-900 tabular-nums">
						<div
							v-for="baris in hasilPesananBaris(draftLunas, formatCurrency)"
							:key="baris.kunci"
							class="flex justify-between gap-3"
						>
							<dt>{{ __(baris.label) }}</dt>
							<dd class="font-semibold">{{ baris.nilai }}</dd>
						</div>
					</dl>
					<TombolTandaTerima
						:terpisah="duaCompany(draftLunas.orders)"
						:printing="printing"
						:offline="offline"
						@print="(mode) => cetakTandaTerima(draftLunas.orders, mode)"
					/>
					<div class="flex flex-wrap gap-2">
						<Button
							variant="solid"
							theme="blue"
							size="lg"
							data-test="draft-buat-nota"
							:class="{ '!bg-[#B83A23]': hp }"
							@click="buatNotaSekarang"
						>
							{{ __("Buat nota sekarang") }}
						</Button>
						<Button variant="outline" size="lg" @click="draftLunas = null">
							{{ __("Sales Order lain") }}
						</Button>
					</div>
				</div>

				<!-- Selesai -->
				<div
					v-else-if="hasil"
					class="rounded-xl bg-green-50 border border-green-200 p-4 flex flex-col gap-3"
				>
					<div class="flex items-start gap-3">
						<span
							class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-600 text-white"
						>
							<FeatherIcon name="check" class="h-5 w-5" aria-hidden="true" />
						</span>
						<div class="flex flex-col gap-0.5">
							<div class="text-base font-semibold text-green-900">
								{{ __("Nota untuk grup {0} sudah dibuat.", [hasil.kode_grup]) }}
							</div>
							<div
								v-if="Number(hasil.change_amount) > 0"
								class="text-sm text-green-800 tabular-nums"
							>
								{{ __("Kembalian {0}", [formatCurrency(hasil.change_amount)]) }}
							</div>
							<div
								v-if="Number(hasil.saldo) > 0"
								data-test="saldo-terpakai"
								class="text-sm text-green-800 tabular-nums"
							>
								{{ __("Saldo pelanggan dipakai {0}", [formatCurrency(hasil.saldo)]) }}
							</div>
							<div v-if="hasil.terakhir" class="text-sm text-green-800">
								{{ __("Semua barang pesanan sudah dikirim.") }}
							</div>
							<div
								v-for="row in hasil.dilunasi || []"
								:key="row.name"
								class="text-sm text-green-800 tabular-nums"
							>
								{{ __("Nota {0} dilunasi {1}", [row.name, formatCurrency(row.amount)]) }}
							</div>
						</div>
					</div>
					<div class="flex flex-wrap gap-2">
						<Button
							v-for="invoice in hasil.invoices"
							:key="invoice.name"
							variant="outline"
							size="lg"
							@click="emit('print-invoice', invoice.name)"
						>
							<template #prefix><FeatherIcon name="printer" class="h-4 w-4" /></template>
							{{ __("Cetak {0}", [invoice.name]) }}
						</Button>
						<Button variant="solid" theme="blue" size="lg" @click="kembaliSetelahBayar">
							<template #prefix><FeatherIcon name="list" class="h-4 w-4" /></template>
							{{ __("Sales Order lain") }}
						</Button>
					</div>
				</div>

				<template v-else>
					<div v-if="adaDraft && !grup" class="flex border-b border-gray-200" role="tablist">
						<button
							v-for="item in tabs"
							:key="item.key"
							type="button"
							role="tab"
							:data-test="`tab-${item.key}`"
							:aria-selected="tab === item.key"
							class="min-h-11 -mb-px border-b-2 px-4 text-sm font-semibold"
							:class="
								tab !== item.key
									? 'border-transparent text-gray-500'
									: hp
										? 'border-[#DC4C31] text-[#B83A23]'
										: 'border-blue-600 text-blue-700'
							"
							@click="pilihTab(item.key)"
						>
							{{ item.label }}
						</button>
					</div>

					<!-- Belum dibayar: saved by the Kepala Toko, waiting for the cashier -->
					<div
						v-if="adaDraft && show && !grup && (!initialKode || tab === 'belum')"
						v-show="tab === 'belum'"
						class="flex flex-col gap-2"
					>
						<p
							v-if="draftDitahan"
							role="alert"
							data-test="draft-ditahan"
							class="rounded-lg border-2 border-amber-400 bg-amber-50 px-3 py-3 text-base font-semibold text-amber-900"
						>
							{{ draftDitahan }}
						</p>
						<p
							v-if="draftGagal"
							role="alert"
							data-test="draft-gagal"
							class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
						>
							{{ draftGagal }}
						</p>
						<p v-if="paying" class="text-sm font-semibold text-gray-700">
							{{ __("Menyimpan pembayaran...") }}
						</p>
						<DraftSoDaftar
							:pos-profile="posProfile"
							:currency="currency"
							:can-pay="!tanpaBayar && !paying"
							:mobile="hp"
							:offline="offline"
							@bayar="mulaiBayarDraft"
							@count="hitungDraft"
						/>
					</div>

					<div v-show="tab === 'siap' || grup" class="flex flex-col gap-4">
					<!-- Kode grup -->
					<div class="flex flex-col gap-1.5">
						<label class="text-sm font-semibold text-gray-800" for="ap-kode">
							{{ __("Kode grup pesanan") }}
						</label>
						<div class="flex gap-2">
							<div class="relative flex-1">
								<FeatherIcon
									name="search"
									class="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
									aria-hidden="true"
								/>
								<input
									id="ap-kode"
									v-model="kode"
									type="text"
									class="h-10 w-full rounded-lg border border-gray-300 bg-white ps-9 pe-3 font-mono text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
									:placeholder="__('Contoh: SOG5-ABC123')"
									:disabled="loading"
									@keyup.enter="cari"
								/>
							</div>
							<Button
								variant="solid"
								theme="blue"
								size="lg"
								class="min-w-24"
								:loading="loading"
								:disabled="!kode.trim() || loading"
								@click="cari"
							>
								<template #prefix><FeatherIcon name="search" class="h-4 w-4" /></template>
								{{ __("Cari") }}
							</Button>
						</div>
						<p
							v-if="error"
							class="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
						>
							<FeatherIcon name="alert-circle" class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
							<span>{{ error }}</span>
						</p>
					</div>

					<!-- Sales Order aktif cabang ini: klik untuk ditagih jadi nota -->
					<section v-if="!grup" class="flex flex-col gap-2">
						<div class="flex items-center justify-between gap-2">
							<h3 class="text-base font-semibold text-gray-900">
								{{ __("Sales Order aktif cabang ini") }}
							</h3>
							<Button variant="outline" size="lg" :loading="loadingDaftar" @click="muatDaftar">
								<template #prefix><FeatherIcon name="refresh-cw" class="h-4 w-4" /></template>
								{{ __("Muat ulang") }}
							</Button>
						</div>
						<p
							v-if="errorDaftar"
							class="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
						>
							<FeatherIcon name="alert-circle" class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
							<span>{{ errorDaftar }}</span>
						</p>
						<p
							v-else-if="!loadingDaftar && !daftarTampil.length"
							class="rounded-lg border border-dashed border-gray-300 px-3 py-6 text-center text-sm text-gray-500"
						>
							{{ __("Tidak ada Sales Order aktif.") }}
						</p>
						<div v-else class="max-h-96 overflow-y-auto rounded-xl border border-gray-200">
							<table class="w-full text-sm">
								<thead class="sticky top-0 bg-gray-50 text-gray-600">
									<tr class="border-b border-gray-200">
										<th class="text-start font-semibold px-3 py-2.5">{{ __("Kode grup") }}</th>
										<th class="text-start font-semibold px-3 py-2.5">{{ __("Customer") }}</th>
										<th class="text-start font-semibold px-3 py-2.5">{{ __("Tgl kirim") }}</th>
										<th class="text-end font-semibold px-3 py-2.5">{{ __("Total") }}</th>
										<th class="text-end font-semibold px-3 py-2.5">{{ __("Sisa") }}</th>
										<th class="w-8 px-1"></th>
									</tr>
								</thead>
								<tbody>
									<tr
										v-for="row in daftarTampil"
										:key="row.kode_grup"
										class="group border-t border-gray-100 cursor-pointer hover:bg-blue-50 focus:bg-blue-50 focus:outline-none"
										tabindex="0"
										@click="pilih(row)"
										@keyup.enter="pilih(row)"
									>
										<td class="px-3 py-3">
											<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
												<span class="font-mono font-semibold">{{ row.kode_grup }}</span>
												<span
													v-if="row.perlu_cek"
													data-test="badge-perlu-cek"
													class="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800"
												>
													<FeatherIcon name="alert-triangle" class="h-3 w-3" aria-hidden="true" />
													{{ __("Perlu Dicek") }}
												</span>
												<span
													v-if="row.status_tutup"
													data-test="badge-tutup"
													class="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800"
												>
													<FeatherIcon name="lock" class="h-3 w-3" aria-hidden="true" />
													{{ __("Ditutup: {0}", [__(row.status_tutup)]) }}
												</span>
											</div>
											<div class="mt-0.5 text-xs text-gray-500">
												{{ row.orders.map((o) => o.name).join(" + ") }}
											</div>
										</td>
										<td class="px-3 py-3">{{ row.customer_name }}</td>
										<td class="px-3 py-3 tabular-nums text-gray-700">
											{{ row.delivery_date || "-" }}
										</td>
										<td class="px-3 py-3 text-end tabular-nums text-gray-600">
											{{ formatCurrency(row.total) }}
										</td>
										<td class="px-3 py-3 text-end tabular-nums font-semibold text-gray-900">
											<span
												v-if="Number(row.sisa) <= 0"
												data-test="lunas-grup"
												class="inline-flex rounded-full bg-[#E3F4E8] px-2.5 py-0.5 text-xs font-semibold text-[#1F6B3A]"
												>{{ __("Lunas") }}</span
											>
											<template v-else>{{ formatCurrency(row.sisa) }}</template>
										</td>
										<td class="px-1 text-gray-400 group-hover:text-blue-600">
											<FeatherIcon name="chevron-right" class="h-4 w-4" aria-hidden="true" />
										</td>
									</tr>
								</tbody>
							</table>
						</div>
					</section>

					<!-- Pesanan dalam grup -->
					<template v-if="grup">
						<Button class="self-start" variant="ghost" size="lg" @click="kembali">
							<template #prefix><FeatherIcon name="arrow-left" class="h-4 w-4" /></template>
							{{ __("Kembali ke daftar Sales Order") }}
						</Button>
						<div class="rounded-xl border border-gray-200 bg-gray-50 p-3 flex flex-col gap-3">
							<div class="grid grid-cols-3 gap-3">
								<div class="flex flex-col gap-0.5">
									<span class="text-xs text-gray-500">{{ __("Customer") }}</span>
									<b class="text-base font-semibold text-gray-900">{{ customer }}</b>
								</div>
								<div class="flex flex-col gap-0.5">
									<span class="text-xs text-gray-500">{{ __("Sisa tagihan pesanan") }}</span>
									<b class="text-base font-semibold tabular-nums text-gray-900">{{ formatCurrency(totalSisa) }}</b>
								</div>
								<div class="flex flex-col gap-0.5">
									<span class="text-xs text-gray-500">{{ __("Sudah uang muka") }}</span>
									<b class="text-base font-semibold tabular-nums text-gray-900">{{
										formatCurrency(totalUangMuka)
									}}</b>
								</div>
							</div>
							<div class="flex flex-wrap items-center gap-2">
								<span
									class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold"
									:class="
										grup.is_cicilan
											? 'bg-blue-100 text-blue-800'
											: 'bg-gray-200 text-gray-700'
									"
								>
									<FeatherIcon
										:name="grup.is_cicilan ? 'check-circle' : 'slash'"
										class="h-3.5 w-3.5"
										aria-hidden="true"
									/>
									{{
										grup.is_cicilan
											? __("Customer boleh cicil")
											: __("Customer ini tidak diperbolehkan cicil")
									}}
								</span>
								<SpgFakturStatus :faktur="grup.faktur" />
							</div>
						</div>

						<!-- Cetak ulang tanda terima pesanan yang sudah menerima uang -->
						<TombolTandaTerima
							v-if="drafts && totalUangMuka > 0"
							:terpisah="duaCompany(orders)"
							:printing="printing"
							:offline="offline"
							@print="(mode) => cetakTandaTerima(orders, mode)"
						/>

						<!-- SO from the offline queue that no longer matched on sync (nextend Perlu Dicek) -->
						<div
							v-if="grup.perlu_cek"
							data-test="perlu-cek"
							class="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 flex flex-col gap-2"
						>
							<div class="flex items-center gap-2 font-semibold">
								<FeatherIcon name="alert-triangle" class="h-4 w-4" aria-hidden="true" />
								{{ __("Perlu Dicek") }}
							</div>
							<p class="whitespace-pre-line">{{ grup.catatan_cek }}</p>
							<div v-if="grup.boleh_tandai_cek">
								<Button variant="outline" size="lg" :loading="menandai" @click="tandaiDicek">
									<template #prefix><FeatherIcon name="check" class="h-4 w-4" /></template>
									{{ __("Sudah dicek") }}
								</Button>
							</div>
							<p v-else>
								{{ __("Kepala Toko atau wakilnya yang memeriksa dan menandai pesanan ini sudah dicek.") }}
							</p>
						</div>

						<!-- A delivery already waits for the Kepala Toko: the way back to its status and to cancel it -->
						<div
							v-if="grup.tertahan"
							data-test="kirim-tertahan"
							class="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 flex flex-col gap-3"
						>
							<p>{{ pesanTertahan }}</p>
							<Button v-if="!tanpaBayar" class="self-start" variant="outline" @click="emit('approval', { ...grup.tertahan, kode_grup: grup.kode_grup })">
								{{ __("Lihat persetujuan") }}
							</Button>
						</div>

						<!-- Close the order and refund the unused down payment (nextend.penjualan_grup.tutup) -->
						<div
							v-if="grup.dibekukan"
							data-test="tutup-beku"
							class="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 flex flex-col gap-3"
						>
							<div class="flex items-center gap-2 font-semibold">
								<FeatherIcon name="lock" class="h-4 w-4" aria-hidden="true" />
								{{ __(grup.status_tutup) }}
							</div>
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
									class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
									:placeholder="__('Alasan menolak (wajib bila ditolak)')"
								/>
								<p
									v-if="alasanSetujuiNonaktif"
									class="text-amber-800"
									data-test="alasan-setujui"
								>
									{{ alasanSetujuiNonaktif }}
								</p>
								<div class="flex flex-wrap gap-2">
									<Button
										variant="solid"
										theme="red"
										size="lg"
										data-test="setujui-tutup"
										:loading="memutuskan"
										:disabled="Boolean(alasanSetujuiNonaktif)"
										@click="putuskanTutup('setujui')"
									>
										<template #prefix><FeatherIcon name="check" class="h-4 w-4" /></template>
										{{ __("Setujui Tutup") }}
									</Button>
									<Button
										variant="outline"
										size="lg"
										:loading="memutuskan"
										:disabled="!alasanTolak.trim()"
										@click="putuskanTutup('tolak')"
									>
										<template #prefix><FeatherIcon name="x" class="h-4 w-4" /></template>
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
							class="flex items-start gap-2 rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700"
						>
							<FeatherIcon name="info" class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
							<span>{{
								__("Pengajuan tutup terakhir ditolak: {0}", [grup.alasan_tolak_tutup || "-"])
							}}</span>
						</div>
						<div
							v-if="formTutup && !grup.dibekukan"
							data-test="form-tutup"
							class="rounded-xl border border-red-200 bg-red-50/50 p-3 flex flex-col gap-3 text-sm"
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
								class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
								:placeholder="__('Alasan tutup pesanan (wajib)')"
							/>
							<div class="flex flex-wrap gap-2">
								<Button
									variant="solid"
									theme="red"
									size="lg"
									:loading="mengajukan"
									:disabled="!alasanTutup.trim()"
									@click="ajukanTutup"
								>
									<template #prefix><FeatherIcon name="send" class="h-4 w-4" /></template>
									{{ __("Ajukan Tutup") }}
								</Button>
								<Button variant="outline" size="lg" @click="formTutup = false">
									<template #prefix><FeatherIcon name="x" class="h-4 w-4" /></template>
									{{ __("Batal") }}
								</Button>
							</div>
						</div>

						<section
							v-for="order in grup.orders"
							:key="order.name"
							class="rounded-xl border border-gray-200 overflow-hidden"
						>
							<div
								class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-3 py-2.5"
							>
								<div class="flex flex-wrap items-center gap-2">
									<span class="font-mono text-sm font-semibold">{{ order.name }}</span>
									<span
										class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
										:class="
											jenisCompany(order.company) === 'CV'
												? 'bg-violet-100 text-violet-800'
												: 'bg-blue-100 text-blue-800'
										"
										>{{ order.company }}</span
									>
								</div>
								<span class="text-sm text-gray-600">
									{{ __("Sisa") }}
									<span
										v-if="Number(order.sisa) <= 0"
										data-test="lunas-order"
										class="ms-1 inline-flex rounded-full bg-[#E3F4E8] px-2.5 py-0.5 text-xs font-semibold text-[#1F6B3A]"
										>{{ __("Lunas") }}</span
									>
									<b v-else class="ms-1 text-base font-semibold tabular-nums text-gray-900">{{
										formatCurrency(order.sisa)
									}}</b>
								</span>
							</div>
							<table class="w-full text-sm">
								<thead class="text-gray-500">
									<tr class="border-b border-gray-100">
										<th class="text-start font-medium px-3 py-2">{{ __("Barang") }}</th>
										<th class="text-end font-medium px-3 py-2">{{ __("Sisa") }}</th>
										<th class="text-end font-medium px-3 py-2">{{ __("Harga") }}</th>
										<template v-if="!tanpaBayar">
											<th class="text-start font-medium px-3 py-2">{{ __("Gudang asal") }}</th>
											<th class="text-end font-medium px-3 py-2">{{ __("Kirim") }}</th>
										</template>
									</tr>
								</thead>
								<tbody>
									<tr
										v-for="item in order.items"
										:key="item.so_detail"
										class="border-b border-gray-100 last:border-0"
									>
										<td class="px-3 py-2 font-medium">
											{{ item.item_name || item.item_code }}
										</td>
										<td class="px-3 py-2 text-end tabular-nums">{{ item.sisa_qty }}</td>
										<td class="px-3 py-2 text-end tabular-nums text-gray-600">
											{{ formatCurrency(item.rate) }}
										</td>
										<td v-if="!tanpaBayar" class="px-3 py-2 align-top" :data-test="`gudang-${item.so_detail}`">
											<template v-if="infoGudang(item)">
												<div
													v-if="infoGudang(item).alokasi.length"
													class="flex flex-wrap gap-1"
												>
													<span
														v-for="a in infoGudang(item).alokasi"
														:key="a.warehouse"
														data-test="chip-gudang"
														class="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800"
														>{{ a.warehouse }}: {{ a.qty }}</span
													>
												</div>
												<p
													v-if="tanpaStok(item)"
													data-test="stok-kosong"
													class="max-w-[16rem] text-xs font-medium text-red-600"
												>
													{{ infoGudang(item).alasan }}
												</p>
												<ul class="mt-1 text-xs text-gray-500" data-test="stok-gudang">
													<li v-for="g in infoGudang(item).gudang" :key="g.warehouse">
														{{ g.warehouse }}: {{ __("stok") }}
														<b class="tabular-nums" :class="g.stok > 0 ? 'text-gray-800' : 'text-red-600'">{{
															g.stok
														}}</b>
													</li>
												</ul>
												<select
													v-if="bolehPilihGudang(item)"
													:data-test="`pilih-gudang-${item.so_detail}`"
													class="mt-1 h-8 w-full rounded-md border border-gray-300 bg-white px-1 text-xs"
													:value="pilihGudang[item.so_detail] || ''"
													:disabled="saving"
													@change="setGudang(item, $event.target.value)"
												>
													<option value="">{{ __("Gudang otomatis") }}</option>
													<option
														v-for="g in infoGudang(item).gudang"
														:key="g.warehouse"
														:value="g.warehouse"
														:disabled="g.stok <= 0"
													>
														{{ g.warehouse }} ({{ __("stok") }} {{ g.stok
														}}{{ g.luar ? ", " + __("cabang lain") : "" }})
													</option>
												</select>
											</template>
											<span v-else class="text-xs text-gray-400">-</span>
										</td>
										<td v-if="!tanpaBayar" class="px-3 py-2 text-end align-top">
											<input
												:data-test="`kirim-${item.so_detail}`"
												type="number"
												min="0"
												:max="maksKirim(item)"
												step="any"
												inputmode="decimal"
												class="h-10 w-24 rounded-lg border bg-white px-2 text-end text-sm font-semibold tabular-nums focus:outline-none focus:ring-2"
												:class="
													qtyError(item)
														? 'border-red-400 focus:ring-red-200'
														: 'border-gray-300 focus:border-blue-500 focus:ring-blue-200'
												"
												:value="kirimQty[item.so_detail]"
												:disabled="saving || tanpaStok(item)"
												@input="setQty(item, $event.target.value)"
											/>
											<div v-if="qtyError(item)" class="mt-0.5 text-xs text-red-600">
												{{ qtyError(item) }}
											</div>
										</td>
									</tr>
								</tbody>
							</table>
							<!-- Below the table: on a phone its columns scroll sideways -->
							<div
								v-for="item in order.items.filter((row) => infoGudang(row)?.perlu_persetujuan)"
								:key="`alasan-${item.so_detail}`"
								class="border-t border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
							>
								<label :for="`alasan-${item.so_detail}`">{{
									__("{0}: stok sendiri masih cukup ({1}), jadi perlu persetujuan Kepala Toko. Alasan:", [
										item.item_name || item.item_code,
										infoGudang(item).stok_sendiri,
									])
								}}</label>
								<input
									:id="`alasan-${item.so_detail}`"
									v-model="alasanGudang[item.so_detail]"
									:data-test="`alasan-gudang-${item.so_detail}`"
									type="text"
									maxlength="140"
									class="mt-1 h-10 w-full rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-900"
									:disabled="saving"
									:placeholder="__('Contoh: lebih dekat ke alamat customer')"
								/>
							</div>
							<div
								class="flex flex-wrap gap-x-4 gap-y-0.5 border-t border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-600"
							>
								<span
									>{{ __("Total") }}
									<b class="font-semibold tabular-nums text-gray-800">{{ formatCurrency(order.total) }}</b></span
								>
								<span
									>{{ __("Uang muka") }}
									<b class="font-semibold tabular-nums text-gray-800">{{ formatCurrency(order.uang_muka) }}</b></span
								>
							</div>
						</section>

						<!-- Diambil di toko atau dikirim sopir -->
						<section v-if="!tanpaBayar" class="rounded-xl border border-gray-200 p-3 flex flex-col gap-3">
							<div class="flex flex-col gap-1.5">
								<span class="text-sm font-semibold text-gray-800">{{
									__("Cara barang diterima customer")
								}}</span>
								<div
									class="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 sm:max-w-md"
									role="group"
								>
									<button
										type="button"
										class="flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
										:class="
											!dikirim
												? 'bg-blue-600 text-white shadow-sm'
												: 'text-gray-700 hover:bg-gray-200'
										"
										:aria-pressed="!dikirim"
										@click="dikirim = false"
									>
										<FeatherIcon name="shopping-bag" class="h-4 w-4" aria-hidden="true" />
										<span>{{ __("Diambil") }}</span>
									</button>
									<button
										type="button"
										class="flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
										:class="
											dikirim
												? 'bg-blue-600 text-white shadow-sm'
												: 'text-gray-700 hover:bg-gray-200'
										"
										:aria-pressed="dikirim"
										@click="dikirim = true"
									>
										<FeatherIcon name="truck" class="h-4 w-4" aria-hidden="true" />
										<span>{{ __("Dikirim") }}</span>
									</button>
								</div>
							</div>
							<template v-if="dikirim">
								<DeliveryRouteSelect v-model="jalurKirim" />
								<div class="flex flex-col gap-1">
									<textarea
										v-model="alamat"
										data-test="kirim-alamat"
										rows="2"
										class="w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2"
										:class="
											alamat.trim()
												? 'border-gray-300 focus:border-blue-500 focus:ring-blue-200'
												: 'border-red-300 focus:border-red-400 focus:ring-red-200'
										"
										:placeholder="__('Alamat kirim')"
									/>
									<p v-if="!alamat.trim()" class="text-sm text-red-600">
										{{ __("Isi alamat kirim.") }}
									</p>
								</div>
								<input
									v-model="catatan"
									type="text"
									class="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
									:placeholder="__('Catatan untuk sopir (opsional)')"
								/>
								<label
									class="flex cursor-pointer items-center gap-2 rounded-lg bg-gray-50 px-3 py-2.5 text-sm font-medium"
								>
									<input
										v-model="bayarDiTempat"
										data-test="kirim-cod"
										type="checkbox"
										class="h-4 w-4 rounded"
									/>
									{{ __("Bayar di Tempat (COD)") }}
								</label>
							</template>
						</section>

						<!-- Saldo pelanggan (retur, uang muka dititip); nominalnya dihitung server -->
						<section
							v-if="!tanpaBayar && pratinjau && (Number(pratinjau.saldo_bisa) > 0 || pratinjau.saldo_alasan)"
							data-test="saldo"
							class="rounded-xl border border-gray-200 p-3 text-sm"
						>
							<label
								v-if="Number(pratinjau.saldo_bisa) > 0"
								class="flex min-h-[44px] cursor-pointer items-center gap-3"
							>
								<input
									v-model="pakaiSaldo"
									type="checkbox"
									data-test="pakai-saldo"
									class="h-5 w-5 rounded"
									:disabled="saving"
								/>
								<span class="flex flex-col">
									<span class="font-semibold text-gray-900">{{ __("Pakai saldo pelanggan") }}</span>
									<span class="text-gray-600">{{
										__("Bisa dipakai {0}", [formatCurrency(pratinjau.saldo_bisa)])
									}}</span>
								</span>
							</label>
							<p v-else data-test="saldo-alasan" class="text-amber-800">{{ pratinjau.saldo_alasan }}</p>
						</section>

						<!-- Tagihan pengiriman ini, dari server (PPN dan uang muka sudah dihitung) -->
						<section
							v-if="pratinjau"
							class="rounded-xl border border-blue-200 bg-blue-50 p-3 flex flex-col gap-2 text-sm"
						>
							<div
								v-if="pratinjau.terakhir"
								data-test="kirim-terakhir"
								class="inline-flex items-center gap-1.5 self-start rounded-full bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white"
							>
								<FeatherIcon name="flag" class="h-3.5 w-3.5" aria-hidden="true" />
								{{ __("Pengiriman terakhir - wajib lunas") }}
							</div>
							<div class="flex justify-between gap-3 text-gray-700">
								<span>{{ __("Tagihan pengiriman ini") }}</span>
								<b data-test="tagihan-kirim" class="font-semibold tabular-nums text-gray-900">{{
									formatCurrency(tagihanKirim)
								}}</b>
							</div>
							<div
								v-if="Number(pratinjau.tagihan_nota_lama) > 0"
								class="flex justify-between gap-3 text-gray-700"
							>
								<span>{{ __("Sisa nota pengiriman sebelumnya") }}</span>
								<b class="font-semibold tabular-nums text-gray-900">{{ formatCurrency(pratinjau.tagihan_nota_lama) }}</b>
							</div>
							<div
								v-if="Number(pratinjau.saldo_dipakai) > 0"
								data-test="saldo-dipakai"
								class="flex justify-between gap-3 text-gray-700"
							>
								<span>{{ __("Dipotong saldo pelanggan") }}</span>
								<b class="font-semibold tabular-nums text-gray-900">−{{ formatCurrency(pratinjau.saldo_dipakai) }}</b>
							</div>
							<div
								class="flex items-baseline justify-between gap-3 border-t border-blue-200 pt-2 text-base"
							>
								<span class="font-semibold text-blue-900">{{
									Number(pratinjau.saldo_dipakai) > 0 ? __("Sisa yang harus dibayar") : __("Total ditagih")
								}}</span>
								<b class="text-xl font-bold tabular-nums text-blue-900">{{
									formatCurrency(pratinjau.total_tagihan)
								}}</b>
							</div>
							<div class="flex justify-between gap-3 text-gray-700">
								<span>{{ __("Minimal bayar") }}</span>
								<b class="font-semibold tabular-nums text-gray-900">{{ formatCurrency(pratinjau.minimal_bayar) }}</b>
							</div>
							<p data-test="kirim-alasan" class="flex items-start gap-2 text-blue-900">
								<FeatherIcon name="info" class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
								<span>{{ pratinjau.alasan }}</span>
							</p>
							<div
								v-if="codTanpaDp"
								data-test="cod-tanpa-dp"
								class="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-2 text-sky-900"
							>
								<FeatherIcon name="info" class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
								<span>
									{{
										__(
											"Pesanan COD tanpa DP: tidak perlu menambahkan pembayaran di kasir. Sopir menagih {0} saat barang sampai.",
											[formatCurrency(totalTagihan)]
										)
									}}
									<b class="mt-1 block font-bold">{{
										__(
											"Tidak perlu menambahkan pembayaran jika tidak ada pembayaran muka dari pelanggan."
										)
									}}</b>
								</span>
							</div>
						</section>
						<p
							v-if="tanpaBayar"
							data-test="tanpa-bayar"
							class="flex items-start gap-2 rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700"
						>
							<FeatherIcon name="info" class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
							<span>{{
								__("Pengiriman dan pembayaran pesanan ini diselesaikan kasir. Sebutkan kode {0} ke kasir.", [grup.kode_grup])
							}}</span>
						</p>
						<p
							v-else-if="blockReason && !grup.tertahan"
							data-test="kirim-blok"
							class="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
						>
							<FeatherIcon name="alert-circle" class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
							<span>{{ blockReason }}</span>
						</p>

						<div class="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-3">
							<Button
								v-if="!grup.dibekukan && !formTutup"
								variant="outline"
								theme="red"
								size="lg"
								:disabled="saving"
								@click="formTutup = true"
							>
								<template #prefix><FeatherIcon name="x-circle" class="h-4 w-4" /></template>
								{{ __("Tutup Pesanan") }}
							</Button>
							<div v-if="!tanpaBayar" class="ms-auto flex flex-wrap gap-2">
								<Button
									v-if="bolehTanpaBayar"
									variant="outline"
									size="lg"
									:loading="saving"
									:disabled="Boolean(blockReason)"
									@click="kirimTanpaBayar"
								>
									<template #prefix><FeatherIcon name="truck" class="h-4 w-4" /></template>
									{{ __("Kirim tanpa bayar") }}
								</Button>
								<!-- Always through the checkout popup, even when the down payment covers it (2026-11-28) -->
								<Button
									v-if="lunasSaldo"
									variant="solid"
									theme="blue"
									size="lg"
									class="min-w-32"
									data-test="simpan-saldo"
									:loading="saving"
									:disabled="Boolean(blockReason)"
									@click="simpan([])"
								>
									<template #prefix><FeatherIcon name="check-circle" class="h-4 w-4" /></template>
									{{ __("Simpan nota, lunas dari saldo") }}
								</Button>
								<Button
									v-else
									variant="solid"
									theme="blue"
									size="lg"
									class="min-w-32"
									:loading="saving"
									:disabled="Boolean(blockReason)"
									@click="showPayment = true"
								>
									<template #prefix>
										<FeatherIcon
											:name="pratinjau && (totalTagihan <= 0 || isCodKirim) ? 'check-circle' : 'credit-card'"
											class="h-4 w-4"
										/>
									</template>
									{{ pratinjau && (totalTagihan <= 0 || isCodKirim) ? __("Checkout") : __("Bayar") }}
								</Button>
							</div>
						</div>
					</template>
					</div>
				</template>
			</div>
		</template>
	</Dialog>

	<!-- Dialog bayar POS yang sama dipakai untuk melunasi sisa pesanan grup. -->
	<PaymentDialog
		ref="kirimDialog"
		v-if="!tanpaBayar"
		v-model="showPayment"
		:grand-total="totalTagihan"
		:subtotal="totalTagihan"
		:pos-profile="posProfile"
		:currency="currency"
		:customer="customer"
		:order-faktur="grup?.faktur"
		:company="firstCompany"
		:ordered-transfer-bills="pratinjau?.urutan_tagihan || null"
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
		:cod-order="isCodKirim"
		@payment-completed="bayar"
	/>

	<PaymentDialog
		ref="draftDialog"
		v-if="adaDraft && !tanpaBayar"
		v-model="showDraftPayment"
		:grand-total="Number(draftBayar?.total || 0)"
		:subtotal="Number(draftBayar?.total || 0)"
		:pos-profile="posProfile"
		:currency="currency"
		:is-offline="offline"
		:customer="draftCustomer"
		:company="draftGroups?.[0]?.company || ''"
		:items="draftItems"
		:sale-groups="draftGroups"
		:fixed-order="draftOrder"
		target-doctype="Sales Order"
		:is-submitting="paying"
		:allow-partial-payment="false"
		:allow-credit-sale="false"
		:allow-delivery="false"
		:allow-customer-credit-payment="false"
		:allow-write-off="false"
		@payment-completed="bayarDraft"
	/>

</template>

<script setup>
import DeliveryRouteSelect from "./DeliveryRouteSelect.vue";
import { isMobileUiActive } from "@/composables/useMotion";
import { call } from "@/utils/apiWrapper";
import TombolTandaTerima from "@/components/sale/TombolTandaTerima.vue";
import { DRAFT_SO, draftSoChanged, serverMessage } from "@/utils/draftSo";
import { hasilPesananBaris } from "@/utils/hasilPesanan";
import { formatCurrency as formatCurrencyUtil } from "@/utils/currency";
import { useToast } from "@/composables/useToast";
import { Button, Dialog, FeatherIcon } from "frappe-ui";
import { computed, nextTick, ref, watch } from "vue";
import DraftSoDaftar from "@/components/so/DraftSoDaftar.vue";
import PaymentDialog from "@/components/sale/PaymentDialog.vue";
import SpgFakturStatus from "@/components/sale/SpgFakturStatus.vue";
import PilihanDana from "@/components/sale/PilihanDana.vue";

const METHOD = "nextend.penjualan_grup.api";

const props = defineProps({
	modelValue: Boolean,
	posProfile: { type: String, default: "" },
	currency: { type: String, default: "IDR" },
	// Open straight on this group (SO Siap Kirim -> Kirim).
	initialKode: { type: String, default: "" },
	// Kepala Toko / Wakil: view, check and decide only; delivery and payment are the cashier's.
	tanpaBayar: { type: Boolean, default: false },
	// Who may see the unpaid Sales Orders: cashiers, Kepala Toko and Wakil (not SPG).
	drafts: { type: Boolean, default: true },
	offline: Boolean,
	printing: Boolean,
});
const emit = defineEmits([
	"update:modelValue",
	"print-invoice",
	"print-order",
	"order-paid",
	"menunggu",
	"approval",
]);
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
const jalurKirim = ref("Pusat");
const catatan = ref("");
const bayarDiTempat = ref(false);
const pratinjau = ref(null);
const errorPratinjau = ref("");
const pakaiSaldo = ref(false);
// Bumped to ask the server for the bill again after a refused save.
const hitungUlang = ref(0);
// Stock per branch warehouse for this delivery (nextend gudang_kirim): the server splits
// each line over the warehouses; pilihGudang = {so_detail: warehouse} picked by the cashier.
const stokGudang = ref(null);
const errorStok = ref("");
const pilihGudang = ref({});
// {so_detail: text}: why another branch ships a line this branch has enough stock of
const alasanGudang = ref({});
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

// Only for the badge colour: PT blue, CV violet.
const jenisCompany = (company) => (/(^|[\s,])CV\b/i.test(company || "") ? "CV" : "PT");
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
				jalur_kirim: jalurKirim.value,
				catatan: catatan.value.trim(),
			}
		: null
);
// Only the warehouses the cashier picked by hand; null = all automatic.
const gudangPayload = computed(() =>
	Object.keys(pilihGudang.value).length ? JSON.stringify(pilihGudang.value) : null
);
const totalTagihan = computed(() => Number(pratinjau.value?.total_tagihan || 0));
const uangMukaKirim = computed(() =>
	(pratinjau.value?.notas || []).reduce((sum, nota) => sum + Number(nota.uang_muka || 0), 0)
);
const isCodKirim = computed(() => dikirim.value && bayarDiTempat.value);
const codTanpaDp = computed(
	() => isCodKirim.value && uangMukaKirim.value <= 0 && totalTagihan.value > 0
);
// Server mengembalikan tagihan yang sudah dipotong saldo; baris tagihan menampilkan sebelum potongan.
const tagihanKirim = computed(
	() => Number(pratinjau.value?.tagihan_baru || 0) + Number(pratinjau.value?.saldo_dipakai || 0),
);
// The customer's credit covers the whole bill: saved without the payment popup.
const lunasSaldo = computed(
	() => Number(pratinjau.value?.saldo_dipakai) > 0 && totalTagihan.value <= 0
);
// Nothing to pay now although something is owed: customer cicil or Bayar di Tempat
const bolehTanpaBayar = computed(
	() =>
		Boolean(pratinjau.value) &&
		totalTagihan.value > 0 &&
		Number(pratinjau.value.minimal_bayar || 0) <= 0
);
// Why this delivery cannot be saved yet, said next to the buttons (plan 2026-11-29 D17)
const pesanTertahan = computed(() => {
	const tertahan = grup.value?.tertahan;
	if (!tertahan) return "";
	return tertahan.approval_rejected
		? __("Pengiriman {0} ditolak Kepala Toko. Batalkan dulu sebelum membuat pengiriman lagi.", [tertahan.name])
		: __("Pengiriman {0} masih menunggu persetujuan Kepala Toko. Pengiriman lain bisa dibuat setelah diputuskan atau dibatalkan.", [tertahan.name]);
});
const blockReason = computed(() => {
	if (grup.value?.dibekukan) return grup.value.pesan_beku;
	if (pesanTertahan.value) return pesanTertahan.value;
	if (errorStok.value) return errorStok.value;
	if (!stokGudang.value) return __("Mengecek stok gudang...");
	if (stokGudang.value.bisa_kirim === false) return stokGudang.value.alasan;
	if (allItems.value.some((item) => qtyError(item)))
		return __("Perbaiki qty kirim yang melebihi sisa.");
	if (!Object.keys(pilihan.value).length) return __("Isi qty barang yang dikirim.");
	if (dikirim.value && !alamat.value.trim()) return __("Isi alamat kirim.");
	const tanpaAlasan = perluKepalaToko.value.find(
		(item) => !(alasanGudang.value[item.so_detail] || "").trim()
	);
	if (tanpaAlasan)
		return __("Isi alasan ambil {0} dari cabang lain.", [tanpaAlasan.item_name || tanpaAlasan.item_code]);
	if (errorPratinjau.value) return errorPratinjau.value;
	if (!pratinjau.value) return __("Menghitung tagihan...");
	if (perluKepalaToko.value.length && totalTagihan.value > 0 && !bolehTanpaBayar.value)
		return __(
			"Masih ada tagihan {0}, jadi belum bisa menunggu persetujuan ambil dari cabang lain. Pilih gudang cabang sendiri.",
			[formatCurrency(totalTagihan.value)]
		);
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

// -- Belum dibayar ---------------------------------------------------------------
const adaDraft = computed(() => props.drafts);
// Phones use the orange palette; the desktop keeps its blue
const hp = ref(false);
const tab = ref("siap");
// Until the cashier picks a tab, an empty "Belum dibayar" gives way to the other list
let tabDipilih = false;
const jumlahDraft = ref(0);
const tabs = computed(() => [
	{
		key: "belum",
		label: jumlahDraft.value
			? __("Belum dibayar ({0})", [jumlahDraft.value])
			: __("Belum dibayar"),
	},
	{ key: "siap", label: __("Siap dibuat nota") },
]);
const kirimDialog = ref(null);
const draftDialog = ref(null);
const draftBayar = ref(null);
const showDraftPayment = ref(false);
const paying = ref(false);
const draftLunas = ref(null);
const draftDitahan = ref("");
const draftGagal = ref("");
const draftGroups = computed(
	() =>
		draftBayar.value?.orders.map((order) => ({
			company: order.company,
			abbr: order.abbr,
			amount: Number(order.total),
		})) || null
);
const draftItems = computed(
	() => draftBayar.value?.orders.flatMap((order) => order.items) || []
);
const draftCustomer = computed(() =>
	draftBayar.value
		? { name: draftBayar.value.customer, customer_name: draftBayar.value.customer_name }
		: null
);
const draftOrder = computed(() =>
	draftBayar.value
		? { deliveryDate: draftBayar.value.delivery_date, poNo: draftBayar.value.po_no || "" }
		: null
);

function pilihTab(key) {
	tab.value = key;
	tabDipilih = true;
}

function hitungDraft(total) {
	jumlahDraft.value = total;
	if (!tabDipilih && !total) tab.value = "siap";
	tabDipilih = true;
}

async function mulaiBayarDraft(detail) {
	if (paying.value) return;
	draftDitahan.value = "";
	draftGagal.value = "";
	draftBayar.value = detail;
	// The dialog reads the order when it opens
	await nextTick();
	showDraftPayment.value = true;
}

async function bayarDraft(paymentData) {
	const draft = draftBayar.value;
	if (!draft || paying.value) return;
	paying.value = true;
	showDraftPayment.value = false;
	try {
		const result = await call(`${DRAFT_SO}.bayar_draft`, {
			kode_grup: draft.kode_grup,
			pos_profile: props.posProfile,
			payments: (paymentData?.payments || []).filter((row) => Number(row.amount) > 0),
			transfer: paymentData?.transfer ? JSON.stringify(paymentData.transfer) : null,
			change_amount: Number(paymentData?.change_amount || 0),
		});
		if (result?.requires_approval) {
			// No money was recorded: the message tells the cashier to hand it back
			draftDitahan.value = result.message;
		} else if (result?.status === "menunggu_cek") {
			emit("menunggu", result);
		} else {
			draftLunas.value = result;
			const terbit = result.orders?.length && result.orders.every((o) => o.docstatus === 1);
			if (terbit) emit("order-paid", result.orders.map((o) => o.name));
		}
	} catch (err) {
		draftDialog.value?.keepEntries?.();
		draftGagal.value = serverMessage(err, __("Pembayaran Sales Order gagal disimpan."));
		showError(draftGagal.value);
	} finally {
		draftBayar.value = null;
		paying.value = false;
		draftSoChanged();
	}
}

const duaCompany = (rows) => new Set((rows || []).map((row) => row.company)).size > 1;

function cetakTandaTerima(rows, mode) {
	emit("print-order", rows.map((row) => row.name), mode);
}

function buatNotaSekarang() {
	const kodeGrup = draftLunas.value.kode_grup;
	draftLunas.value = null;
	pilihTab("siap");
	kode.value = kodeGrup;
	cari();
}

watch(show, (open) => {
	if (!open) return;
	reset();
	draftLunas.value = null;
	draftDitahan.value = "";
	draftGagal.value = "";
	showDraftPayment.value = false;
	draftBayar.value = null;
	hp.value = isMobileUiActive();
	tabDipilih = Boolean(props.initialKode);
	tab.value = props.initialKode || !adaDraft.value ? "siap" : "belum";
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
	jalurKirim.value = "Pusat";
	catatan.value = "";
	bayarDiTempat.value = false;
	pakaiSaldo.value = false;
	pratinjau.value = null;
	errorPratinjau.value = "";
	stokGudang.value = null;
	errorStok.value = "";
	pilihGudang.value = {};
	alasanGudang.value = {};
}

const infoGudang = (item) => stokGudang.value?.rows?.[item.so_detail] || null;
// A stock line with nothing in any warehouse of its company: the qty cannot be entered.
const tanpaStok = (item) => {
	const info = infoGudang(item);
	return Boolean(info) && Number(info.maks_qty) <= 0;
};
// Another branch may still have what this branch ran out of.
const bolehPilihGudang = (item) => {
	const gudang = infoGudang(item).gudang;
	return gudang.length > 1 && (!tanpaStok(item) || gudang.some((g) => Number(g.stok) > 0));
};
const perluKepalaToko = computed(() =>
	allItems.value.filter(
		(item) => pilihan.value[item.so_detail] && infoGudang(item)?.perlu_persetujuan
	)
);
const maksKirim = (item) => {
	const info = infoGudang(item);
	return info ? Math.min(Number(item.sisa_qty), Number(info.maks_qty)) : Number(item.sisa_qty);
};

function qtyError(item) {
	const qty = Number(kirimQty.value[item.so_detail] || 0);
	if (qty < 0) return __("Tidak boleh minus");
	if (qty > Number(item.sisa_qty)) return __("Melebihi sisa {0}", [item.sisa_qty]);
	const info = infoGudang(item);
	if (info && qty > Number(info.maks_qty)) {
		return Number(info.maks_qty) <= 0
			? info.alasan
			: __("Stok gudang hanya cukup {0}; sisanya tetap di pesanan", [info.maks_qty]);
	}
	return "";
}

function setGudang(item, warehouse) {
	const next = { ...pilihGudang.value };
	if (warehouse) next[item.so_detail] = warehouse;
	else delete next[item.so_detail];
	pilihGudang.value = next;
}

// Stock per warehouse and the automatic split, refreshed when the qty or a warehouse pick changes.
// The first answer also caps the default qty (all remaining) to the stock; the rest stays on the order.
let stokTimer = null;
let stokToken = 0;
function muatStok(awal = false) {
	clearTimeout(stokTimer);
	if (!grup.value || grup.value.dibekukan) return;
	const token = ++stokToken;
	stokTimer = setTimeout(
		async () => {
			try {
				const result = await call(`${METHOD}.stok_gudang_pengiriman`, {
					kode_grup: grup.value.kode_grup,
					pos_profile: props.posProfile,
					qty: awal ? null : JSON.stringify(pilihan.value),
					gudang: JSON.stringify(pilihGudang.value),
				});
				if (token !== stokToken) return;
				errorStok.value = "";
				if (awal) {
					kirimQty.value = Object.fromEntries(
						allItems.value.map((item) => {
							const info = result?.rows?.[item.so_detail];
							const maks = info ? Math.min(Number(item.sisa_qty), Number(info.maks_qty)) : item.sisa_qty;
							return [item.so_detail, maks];
						})
					);
				}
				stokGudang.value = result || { rows: {}, bisa_kirim: true };
			} catch (err) {
				if (token === stokToken)
					errorStok.value = err.message || __("Stok gudang tidak dapat dimuat.");
			}
		},
		awal ? 0 : 300
	);
}
watch(
	() => JSON.stringify([grup.value?.kode_grup, pilihan.value, pilihGudang.value]),
	() => {
		if (stokGudang.value) muatStok();
	}
);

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
			pilihGudang.value,
			Boolean(stokGudang.value),
			pakaiSaldo.value,
			hitungUlang.value,
		]),
	() => {
		clearTimeout(pratinjauTimer);
		pratinjau.value = null;
		errorPratinjau.value = "";
		if (!grup.value || grup.value.dibekukan || !Object.keys(pilihan.value).length) return;
		if (!stokGudang.value || stokGudang.value.bisa_kirim === false) return;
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
					...(gudangPayload.value ? { gudang: gudangPayload.value } : {}),
					...(pakaiSaldo.value ? { pakai_saldo: 1 } : {}),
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
		if (!props.tanpaBayar) muatStok(true);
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
			...(gudangPayload.value ? { gudang: gudangPayload.value } : {}),
			...(perluKepalaToko.value.length
				? { alasan_gudang: JSON.stringify(alasanGudang.value) }
				: {}),
			pengiriman: pengirimanPayload.value ? JSON.stringify(pengirimanPayload.value) : null,
			transfer: transfer ? JSON.stringify(transfer) : null,
			...(Number(pratinjau.value?.saldo_dipakai) > 0
				? { saldo: pratinjau.value.saldo_dipakai }
				: {}),
		});
		showPayment.value = false;
		if (hasil.value?.requires_approval) {
			const result = hasil.value;
			hasil.value = null;
			emit("approval", result);
			return;
		}
		if (hasil.value?.status === "menunggu_cek") {
			// Paid by transfer: the nota waits for treasury like a held sale (nextend cek_bayar).
			const result = hasil.value;
			hasil.value = null;
			emit("menunggu", result);
			return;
		}
		showSuccess(__("Nota pengiriman tersimpan."));
	} catch (err) {
		kirimDialog.value?.keepEntries?.();
		error.value = serverMessage(err, __("Nota pengiriman belum bisa disimpan."));
		showError(error.value);
		// The credit may have changed since the preview: show the new figures.
		if (pakaiSaldo.value) hitungUlang.value += 1;
	} finally {
		saving.value = false;
	}
}
</script>
