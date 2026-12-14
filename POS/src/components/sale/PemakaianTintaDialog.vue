<template>
	<Dialog v-model="show" :options="{ title: __('Tinta'), size: '3xl' }">
		<template #body-content>
			<div class="flex flex-col gap-3 text-start">
				<div class="flex gap-1 border-b border-gray-200" role="tablist">
					<button
						v-for="item in TABS"
						:key="item.key"
						type="button"
						role="tab"
						:aria-selected="tab === item.key"
						:data-test="`tab-${item.key}`"
						class="px-3 py-1.5 text-sm -mb-px border-b-2"
						:class="
							tab === item.key
								? 'border-blue-600 text-blue-700 font-semibold'
								: 'border-transparent text-gray-600 hover:text-gray-900'
						"
						@click="tab = item.key"
					>
						{{ __(item.label) }}
						<span v-if="item.key === 'riwayat' && uploads.length" class="text-xs text-gray-500">
							({{ uploads.length }})
						</span>
					</button>
				</div>

				<div v-show="tab === 'tuang'" role="tabpanel" data-test="panel-tuang">
					<TuangTintaPanel :active="show && tab === 'tuang'" :default-warehouse="defaultWarehouse" />
				</div>

				<div v-show="tab === 'opname'" role="tabpanel" data-test="panel-opname">
					<OpnameKanisterPanel :active="show && tab === 'opname'" />
				</div>

				<div v-show="tab === 'upload'" class="flex flex-col gap-3" role="tabpanel" data-test="panel-upload">
					<!-- New upload -->
					<div class="border border-gray-200 rounded-lg p-3 flex flex-col gap-2" data-test="upload">
						<div class="text-sm font-semibold text-gray-900">{{ __("Upload Baru") }}</div>
						<!-- 1. Format (sudah per brand) + template -->
						<div class="flex flex-wrap items-end gap-2">
							<label class="text-xs text-gray-600 flex flex-1 min-w-[14rem] flex-col gap-1">
								{{ __("Format") }}
								<select
									v-model="pilihan"
									class="h-9 text-sm border border-gray-300 rounded px-2"
									:aria-label="__('Format')"
									data-test="pilih-format"
								>
									<option value="" disabled>{{ __("Pilih format") }}</option>
									<option v-for="opsi in pilihanFormat" :key="opsi.value" :value="opsi.value">
										{{ opsi.label }}
									</option>
								</select>
							</label>
							<a
								v-if="brandTemplate !== null"
								:href="templateUrl"
								class="h-9 inline-flex items-center px-3 text-sm rounded bg-gray-100 hover:bg-gray-200 text-gray-800"
								data-test="download-template"
							>
								{{ __("Download Template") }}
							</a>
							<span
								v-else
								class="h-9 inline-flex items-center px-3 text-sm rounded bg-gray-50 text-gray-400"
								:title="__('Pilih format dulu')"
								data-test="download-template-nonaktif"
							>
								{{ __("Download Template") }}
							</span>
						</div>
						<p v-if="!pilihanFormat.length && !loadingList" class="text-xs text-yellow-700">
							{{ __("Belum ada tinta add on yang tercatat di cabang ini.") }}
						</p>
						<p v-if="selectedFormat" class="text-xs text-gray-500" data-test="info-satuan">
							<template v-if="selectedFormat.satuan_mesin">
								{{ __("Angka tinta di file ini dalam satuan") }}
								<span class="font-semibold">{{ selectedFormat.satuan_mesin }}</span>
								<template v-if="selectedFormat.konversi">
									({{ selectedFormat.konversi }})
								</template>.
							</template>
							<template v-else>
								{{ __("Satuan tinta brand ini belum diatur. Minta admin mengisi Pengaturan Tinta.") }}
							</template>
						</p>

						<div class="border-t border-gray-200" />

						<!-- 2. Tanggal + gudang + file -->
						<div class="flex flex-wrap items-end gap-2">
							<label class="text-xs text-gray-600 flex flex-col gap-1">
								{{ __("Tanggal") }}
								<input
									v-model="tanggal"
									type="date"
									:max="today()"
									class="h-9 text-sm border border-gray-300 rounded px-2"
									data-test="tanggal"
								/>
							</label>
							<label class="text-xs text-gray-600 flex flex-col gap-1">
								{{ __("Gudang") }}
								<select
									v-model="warehouse"
									class="h-9 min-w-[10rem] text-sm border border-gray-300 rounded px-2"
									:aria-label="__('Gudang')"
									data-test="gudang-upload"
								>
									<option v-for="wh in warehouses" :key="wh" :value="wh">{{ wh }}</option>
								</select>
							</label>
							<label class="text-xs text-gray-600 flex flex-1 min-w-[14rem] flex-col gap-1">
								{{ __("File") }}
								<input
									ref="fileInput"
									type="file"
									:accept="format === MANUAL ? '.xlsx,.csv' : '.xlsx,.xls,.csv'"
									class="h-9 text-sm file:me-2 file:h-9 file:rounded file:border file:border-solid file:border-gray-300 file:bg-white file:text-gray-800 file:px-3"
									data-test="file"
									@change="onFileChosen"
								/>
							</label>
						</div>

						<!-- 3. Proses -->
						<div class="flex flex-wrap items-center gap-3">
							<Button
								variant="solid"
								theme="blue"
								:loading="previewing"
								:disabled="previewing || !bisaProses"
								data-test="proses"
								@click="proses"
							>
								{{ __("Proses") }}
							</Button>
							<span class="text-xs text-gray-500">
								{{
									format === MANUAL
										? __("Satu baris per job per colorant: Kode Job, Nama Colorant (pilih dari daftar), Jumlah Kaleng, dan Qty dalam satuan di judul kolom.")
										: __("Upload sore saat closing, setelah semua penjualan hari ini masuk. Hanya job di tanggal itu yang diproses.")
								}}
							</span>
						</div>
						<p class="text-xs text-blue-700">
							{{ __("Upload ini hanya riwayat pembanding. Stok tinta dipotong lewat Tuang Tinta yang disetujui Auditor.") }}
						</p>
						<p v-if="error" class="text-sm text-red-600">{{ error }}</p>
					</div>

					<!-- Preview: file mesin dan template global (job per baris) -->
					<div
						v-if="preview"
						class="border border-gray-200 rounded-lg p-3 flex flex-col gap-2"
					>
						<div class="flex flex-wrap items-center gap-2 text-sm">
							<span class="font-semibold">{{ __("Preview") }}</span>
							<span class="text-gray-700">{{ preview.format.name }}</span>
							<span v-if="preview.format.versi" class="text-gray-500">
								{{ processLabel(preview.format) }} · {{ __("versi {0}", [preview.format.versi]) }}
							</span>
						</div>
						<ul v-if="preview.errors.length" class="text-sm text-red-600 list-disc ps-5">
							<li v-for="message in preview.errors" :key="message">{{ message }}</li>
						</ul>

						<div v-if="preview.sheet && preview.sheet.columns.length" class="overflow-x-auto text-xs">
							<div class="font-semibold text-gray-900 mb-1">{{ __("Isi file yang diproses") }}</div>
							<table class="border-collapse whitespace-nowrap" data-test="sheet">
								<tbody>
									<tr>
										<th class="border border-gray-200 bg-gray-100 px-2 py-1"></th>
										<th
											v-for="column in preview.sheet.columns"
											:key="column.huruf"
											class="border border-gray-200 bg-gray-100 px-2 py-1 font-medium text-gray-500"
										>
											{{ column.huruf }}
										</th>
									</tr>
									<tr>
										<td class="border border-gray-200 bg-gray-100 px-2 py-1"></td>
										<td
											v-for="column in preview.sheet.columns"
											:key="column.huruf"
											class="border border-gray-200 bg-green-50 px-2 py-1 font-semibold text-gray-900"
										>
											{{ column.peran.join(", ") }}
										</td>
									</tr>
									<tr>
										<td class="border border-gray-200 bg-gray-100 px-2 py-1 text-center text-gray-500">
											{{ preview.sheet.baris_header }}
										</td>
										<td
											v-for="column in preview.sheet.columns"
											:key="column.huruf"
											class="border border-gray-200 px-2 py-1 font-semibold"
										>
											{{ column.header }}
										</td>
									</tr>
									<template v-for="(row, index) in preview.sheet.rows" :key="row.row_no">
										<tr v-if="row.row_no > previousRow(index) + 1">
											<td class="border border-gray-200 bg-gray-100 px-2 text-center text-gray-500">…</td>
											<td :colspan="preview.sheet.columns.length" class="border-y border-gray-200"></td>
										</tr>
										<tr>
											<td class="border border-gray-200 bg-gray-100 px-2 py-1 text-center text-gray-500">
												{{ row.row_no }}
											</td>
											<td
												v-for="(cell, cellIndex) in row.cells"
												:key="cellIndex"
												class="border border-gray-200 px-2 py-1 align-top"
											>
												<div class="whitespace-pre">{{ String(cell.nilai ?? "").trim() }}</div>
												<div v-if="cell.hasil" class="whitespace-pre text-[11px] text-gray-500">→ {{ cell.hasil }}</div>
											</td>
										</tr>
									</template>
								</tbody>
							</table>
						</div>

						<div class="flex flex-wrap gap-3 text-sm">
							<span>{{ __("{0} job baru", [preview.counts.baru]) }}</span>
							<span>{{ __("{0} kaleng", [preview.counts.kaleng]) }}</span>
							<span v-if="preview.counts.punya_hpp_mesin" class="font-semibold">
								{{ __("HPP Mesin {0}", [money(preview.counts.hpp_mesin_total)]) }}
							</span>
							<span class="text-gray-500">
								{{ __("{0} sudah pernah diunggah", [preview.counts.sudah_diimpor]) }}
							</span>
							<span v-if="preview.counts.di_luar_periode" class="text-gray-500">
								{{ __("{0} di luar periode", [preview.counts.di_luar_periode]) }}
							</span>
							<span class="text-gray-500">
								{{ __("{0} sebelum tanggal hitung", [preview.counts.sebelum_mulai]) }}
							</span>
							<span v-if="preview.counts.penyesuaian" class="text-gray-500">
								{{ __("{0} penyesuaian", [preview.counts.penyesuaian]) }}
							</span>
							<span
								v-if="preview.periode.dari"
								class="text-gray-500"
							>
								{{ preview.periode.dari }} – {{ preview.periode.sampai }}
							</span>
						</div>

						<div v-if="preview.rows.length" class="max-h-72 overflow-y-auto">
							<table class="w-full text-xs">
								<thead class="text-gray-500 border-b border-gray-200">
									<tr>
										<th class="py-1 pe-2 text-start">{{ __("Kode") }}</th>
										<th class="py-1 pe-2 text-start">{{ __("Item") }}</th>
										<th class="py-1 pe-2 text-end">{{ __("Jumlah Mesin") }}</th>
										<th class="py-1 pe-2 text-end">{{ __("Faktor") }}</th>
										<th class="py-1 pe-2 text-end">{{ __("Qty Stok") }}</th>
										<th class="py-1 text-start">{{ __("Status") }}</th>
									</tr>
								</thead>
								<tbody>
									<tr
										v-for="row in preview.rows"
										:key="row.row_no"
										class="border-b border-gray-50 align-top"
										:class="ROW_CLASS[row.status]"
									>
										<td class="py-1 pe-2">{{ row.kode }}</td>
										<td class="py-1 pe-2">
											<div class="font-medium text-gray-900">{{ row.item_code || "-" }}</div>
											<div class="text-gray-500">{{ row.item_name || "" }}</div>
										</td>
										<td class="py-1 pe-2 text-end whitespace-nowrap">
											{{ row.jumlah_mesin }} {{ row.satuan_mesin || "" }}
										</td>
										<td class="py-1 pe-2 text-end">{{ row.faktor || "-" }}</td>
										<td class="py-1 pe-2 text-end whitespace-nowrap">
											{{ row.qty === null ? "-" : `${row.qty} ${row.stock_uom || ""}` }}
										</td>
										<td class="py-1">
											<span v-if="row.status === 'ok'">✓</span>
											<div v-for="message in row.messages" :key="message">
												{{ row.status === "error" ? "✗" : "⚠" }} {{ message }}
											</div>
										</td>
									</tr>
								</tbody>
							</table>
						</div>

						<div v-if="preview.jobs.length" class="space-y-2" data-test="cek-nota">
							<div>
								<div class="font-semibold text-gray-900">{{ __("Cek Nota per Job") }}</div>
								<div class="text-xs text-gray-500">
									{{ __("Setiap cat yang diaduk mesin dicari notanya lewat No. Job yang diketik di nota.") }}
								</div>
							</div>
							<ul class="text-xs space-y-0.5" data-test="keterangan-status">
								<li v-for="item in matchLegend" :key="item.status">
									<span class="font-semibold text-gray-900">{{ __(item.status) }}</span>
									<span class="text-gray-500"> ({{ item.count }})</span>: {{ __(item.text) }}
								</li>
							</ul>
							<div class="max-h-72 overflow-y-auto">
								<table class="w-full text-xs">
									<thead class="text-gray-500 border-b border-gray-200">
										<tr>
											<th class="py-1 pe-2 text-start">{{ __("No. Job") }}</th>
											<th class="py-1 pe-2 text-start">{{ __("Waktu") }}</th>
											<th class="py-1 pe-2 text-start">{{ __("Warna") }}</th>
											<th class="py-1 pe-2 text-end">{{ __("Kaleng") }}</th>
											<th v-if="preview.counts.punya_hpp_mesin" class="py-1 pe-2 text-end">{{ __("HPP Mesin") }}</th>
											<th class="py-1 pe-2 text-start">{{ __("Nota") }}</th>
											<th class="py-1 text-start">{{ __("Status") }}</th>
										</tr>
									</thead>
									<tbody>
										<tr
											v-for="job in preview.jobs"
											:key="job.no_job"
											class="border-b border-gray-50"
											:class="MATCH_CLASS[job.status_cocok] || ''"
										>
											<td class="py-1 pe-2">{{ job.no_job }}</td>
											<td class="py-1 pe-2 whitespace-nowrap">{{ job.waktu }}</td>
											<td class="py-1 pe-2">{{ job.warna }}</td>
											<td class="py-1 pe-2 text-end">{{ job.kaleng }}</td>
											<td v-if="preview.counts.punya_hpp_mesin" class="py-1 pe-2 text-end whitespace-nowrap">
												{{ job.hpp_mesin === null || job.hpp_mesin === undefined ? "-" : money(job.hpp_mesin) }}
											</td>
											<td class="py-1 pe-2">{{ job.sales_invoice || "-" }}</td>
											<td class="py-1">{{ __(job.status_cocok) }}</td>
										</tr>
									</tbody>
								</table>
							</div>
						</div>

						<div v-if="preview.nota_kurang.length" class="text-xs">
							<div class="font-semibold text-gray-900 mb-1">{{ __("Nota Belum Terpenuhi") }}</div>
							<div v-for="nota in preview.nota_kurang" :key="nota.sales_invoice">
								{{ nota.sales_invoice }} · {{ nota.no_job }} · {{ __("qty {0}, terisi {1}", [nota.qty, nota.kaleng]) }}
							</div>
						</div>

						<div v-if="preview.nota_tanpa_job.length" class="text-xs">
							<div class="font-semibold text-gray-900 mb-1">{{ __("Nota Tanpa Job di File") }}</div>
							<div v-for="nota in preview.nota_tanpa_job" :key="nota.no_job">
								{{ nota.sales_invoice }} · {{ nota.no_job }} · {{ nota.item_code }} · {{ nota.posting_date }}
							</div>
						</div>

						<div class="flex justify-end gap-2">
							<Button variant="subtle" @click="resetUpload">{{ __("Batal") }}</Button>
							<Button
								theme="blue"
								variant="solid"
								:disabled="!preview.can_submit"
								:loading="submitting"
								@click="submitUpload"
							>
								{{ __("Ajukan") }}
							</Button>
						</div>
						<ul v-if="!preview.can_submit" class="text-xs text-red-600 list-disc ps-5" data-test="alasan">
							<li v-for="reason in preview.alasan" :key="reason">{{ reason }}</li>
						</ul>
					</div>
				</div>

				<div v-show="tab === 'riwayat'" class="flex flex-col gap-3" role="tabpanel" data-test="panel-riwayat">
					<!-- History -->
					<div class="flex flex-wrap items-end gap-2" data-test="filter-riwayat">
						<label class="text-xs text-gray-600 flex flex-col gap-1">
							{{ __("Gudang") }}
							<select
								v-model="warehouse"
								class="h-9 min-w-[10rem] text-sm border border-gray-300 rounded px-2"
								:aria-label="__('Gudang Riwayat')"
							>
								<option v-for="wh in warehouses" :key="wh" :value="wh">{{ wh }}</option>
							</select>
						</label>
						<label class="text-xs text-gray-600 flex flex-col gap-1">
							{{ __("Dari") }}
							<input v-model="riwayatDari" type="date" class="h-9 text-sm border border-gray-300 rounded px-2" data-test="riwayat-dari" />
						</label>
						<label class="text-xs text-gray-600 flex flex-col gap-1">
							{{ __("Sampai") }}
							<input v-model="riwayatSampai" type="date" class="h-9 text-sm border border-gray-300 rounded px-2" data-test="riwayat-sampai" />
						</label>
						<label class="text-xs text-gray-600 flex flex-col gap-1">
							{{ __("Brand") }}
							<select
								v-model="riwayatBrand"
								class="h-9 min-w-[8rem] text-sm border border-gray-300 rounded px-2"
								:aria-label="__('Brand Riwayat')"
								data-test="riwayat-brand"
							>
								<option :value="null">{{ __("Semua") }}</option>
								<option v-for="name in semuaBrand" :key="name" :value="name">{{ brandLabel(name) }}</option>
							</select>
						</label>
						<Button variant="subtle" :loading="loadingList" @click="loadUploads">
							{{ __("Refresh") }}
						</Button>
					</div>
					<div class="flex flex-col gap-2">
						<p v-if="historyError" class="text-sm text-red-600">{{ historyError }}</p>
						<div v-if="!uploads.length" class="text-sm text-gray-500">
							{{ __("Belum ada upload untuk gudang dan filter ini.") }}
						</div>
						<div
							v-for="upload in uploads"
							:key="upload.name"
							class="border border-gray-200 rounded-lg p-2 flex flex-col gap-2"
							data-test="riwayat-item"
						>
						<div class="flex items-start justify-between gap-2">
							<div class="min-w-0">
								<div class="text-sm font-semibold text-gray-900">{{ upload.name }}</div>
								<div class="text-xs text-gray-500">
									{{ brandLabel(upload.brand || "") }} ·
									{{ upload.periode_dari }} – {{ upload.periode_sampai }} ·
									<template v-if="upload.sumber === 'File Mesin'">
										{{ __("{0} job mesin", [upload.rows]) }}
									</template>
									<template v-else-if="upload.sumber === 'Template Global'">
										{{ __("{0} job · template global", [upload.rows]) }}
									</template>
									<template v-else>
										{{ __("{0} tinta", [upload.rows]) }}
									</template>
									<template v-if="upload.pending">
										· {{ __("{0} pending", [upload.pending]) }}
									</template>
								</div>
								<div v-if="upload.alasan_tolak" class="text-xs text-red-600">
									{{ upload.alasan_tolak }}
								</div>
							</div>
							<div class="flex flex-col items-end gap-1">
								<span
									class="text-[11px] font-semibold px-2 py-0.5 rounded whitespace-nowrap"
									:class="STATUS_CLASS[upload.status] || 'bg-gray-100 text-gray-700'"
								>
									{{ upload.status }}
								</span>
								<Button
									v-if="['File Mesin', 'Template Global'].includes(upload.sumber)"
									variant="subtle"
									size="sm"
									:loading="detailLoading === upload.name"
									data-test="riwayat-buka"
									@click="toggleDetail(upload.name)"
								>
									{{ detail?.name === upload.name ? __("Tutup") : __("Lihat isi") }}
								</Button>
								<Button
									v-if="upload.can_cancel"
									variant="subtle"
									size="sm"
									:loading="cancelling === upload.name"
									@click="cancelUpload(upload)"
								>
									{{ __("Batalkan") }}
								</Button>
							</div>
						</div>
						<div
							v-if="detail?.name === upload.name"
							class="border-t border-gray-100 pt-2 text-xs flex flex-col gap-2"
							data-test="riwayat-detail"
						>
							<p v-if="!detail.jobs.length" class="text-gray-500">
								{{ detail.status === "Dibatalkan" ? __("Upload ini sudah dibatalkan, jadi tidak ada job yang tercatat.") : __("Tidak ada job di upload ini.") }}
							</p>
							<table v-else class="w-full">
								<thead class="text-gray-500 border-b border-gray-200">
									<tr>
										<th class="py-1 pe-2 text-start">{{ __("No. Job") }}</th>
										<th class="py-1 pe-2 text-start">{{ __("Waktu") }}</th>
										<th class="py-1 pe-2 text-start">{{ __("Warna") }}</th>
										<th class="py-1 pe-2 text-end">{{ __("Kaleng") }}</th>
										<th class="py-1 pe-2 text-start">{{ __("Nota") }}</th>
										<th class="py-1 text-start">{{ __("Status") }}</th>
									</tr>
								</thead>
								<tbody>
									<tr v-for="job in detail.jobs" :key="job.no_job" class="border-b border-gray-50">
										<td class="py-1 pe-2">{{ job.no_job }}</td>
										<td class="py-1 pe-2 whitespace-nowrap">{{ job.waktu }}</td>
										<td class="py-1 pe-2">{{ job.warna }}</td>
										<td class="py-1 pe-2 text-end">{{ job.kaleng }}</td>
										<td class="py-1 pe-2">{{ job.sales_invoice || "-" }}</td>
										<td class="py-1">{{ job.status_cocok || "-" }}</td>
									</tr>
								</tbody>
							</table>
							<table v-if="detail.tinta.length" class="w-full" data-test="riwayat-tinta">
								<thead class="text-gray-500 border-b border-gray-200">
									<tr>
										<th class="py-1 pe-2 text-start">{{ __("Kode") }}</th>
										<th class="py-1 pe-2 text-start">{{ __("Item") }}</th>
										<th class="py-1 pe-2 text-end">{{ __("Jumlah Mesin") }}</th>
										<th class="py-1 text-end">{{ __("Job") }}</th>
									</tr>
								</thead>
								<tbody>
									<tr v-for="row in detail.tinta" :key="`${row.kode}-${row.item_code}-${row.faktor}`" class="border-b border-gray-50">
										<td class="py-1 pe-2">{{ row.kode }}</td>
										<td class="py-1 pe-2">{{ row.item_name || row.item_code }}</td>
										<td class="py-1 pe-2 text-end whitespace-nowrap">{{ row.jumlah_mesin }} {{ row.satuan_mesin || "" }}</td>
										<td class="py-1 text-end">{{ row.jobs }}</td>
									</tr>
								</tbody>
							</table>
						</div>
						</div>
					</div>
				</div>

				<div v-show="tab === 'laporan'" class="flex flex-col gap-3" role="tabpanel" data-test="panel-laporan">
					<!-- Laporan -->
					<div class="border border-gray-200 rounded-lg p-3 flex flex-col gap-2" data-test="laporan">
						<div class="flex flex-wrap items-end gap-2">
							<label class="text-xs text-gray-600 flex flex-col gap-1">
								{{ __("Gudang") }}
								<select
									v-model="warehouse"
									class="h-8 min-w-[10rem] text-sm border border-gray-300 rounded px-2"
									:aria-label="__('Gudang Laporan')"
								>
									<option v-for="wh in warehouses" :key="wh" :value="wh">{{ wh }}</option>
								</select>
							</label>
							<label class="text-xs text-gray-600 flex flex-col gap-1">
								{{ __("Dari") }}
								<input v-model="reportDari" type="date" class="h-8 text-sm border border-gray-300 rounded px-2" />
							</label>
							<label class="text-xs text-gray-600 flex flex-col gap-1">
								{{ __("Sampai") }}
								<input v-model="reportSampai" type="date" class="h-8 text-sm border border-gray-300 rounded px-2" />
							</label>
							<label class="text-xs text-gray-600 flex flex-col gap-1">
								{{ __("Brand") }}
								<select
									v-model="reportBrand"
									class="h-8 text-sm border border-gray-300 rounded px-2"
									:aria-label="__('Brand Laporan')"
								>
									<option value="">{{ __("Semua") }}</option>
									<option v-for="name in reportBrands" :key="name" :value="name">{{ name }}</option>
								</select>
							</label>
							<Button variant="subtle" :loading="loadingReport" @click="loadReport">
								{{ __("Tampilkan") }}
							</Button>
						</div>
						<p v-if="reportError" class="text-sm text-red-600">{{ reportError }}</p>
						<p v-else-if="report && !report.brands.length" class="text-sm text-gray-500">
							{{ __("Belum ada pemakaian tinta yang diunggah pada periode ini.") }}
						</p>
						<div
							v-for="entry in report?.brands || []"
							:key="entry.brand"
							class="border-t border-gray-100 pt-2 flex flex-col gap-2"
							data-test="laporan-brand"
						>
							<div class="flex flex-wrap items-center gap-3 text-sm">
								<span class="font-semibold text-gray-900">{{ entry.brand }}</span>
								<span class="text-gray-500">
									{{ __("riwayat") }}
								</span>
								<span>{{ __("{0} job", [entry.jobs]) }}</span>
								<span>{{ __("{0} kaleng", [entry.kaleng]) }}</span>
							</div>
							<table v-if="entry.tinta.length" class="w-full text-xs">
								<thead class="text-gray-500 border-b border-gray-200">
									<tr>
										<th class="py-1 pe-2 text-start">{{ __("Kode") }}</th>
										<th class="py-1 pe-2 text-start">{{ __("Item") }}</th>
										<th class="py-1 pe-2 text-end">{{ __("Jumlah Mesin") }}</th>
										<th class="py-1 pe-2 text-end">{{ __("Faktor") }}</th>
										<th class="py-1 pe-2 text-end">{{ __("Qty Stok") }}</th>
										<th class="py-1 text-end">{{ __("Job") }}</th>
									</tr>
								</thead>
								<tbody>
									<tr
										v-for="row in entry.tinta"
										:key="`${row.kode}-${row.item_code}-${row.faktor}`"
										class="border-b border-gray-50"
									>
										<td class="py-1 pe-2">{{ row.kode }}</td>
										<td class="py-1 pe-2">{{ row.item_name || row.item_code }}</td>
										<td class="py-1 pe-2 text-end whitespace-nowrap">
											{{ row.jumlah_mesin }} {{ row.satuan_mesin || "" }}
										</td>
										<td class="py-1 pe-2 text-end">{{ row.faktor }}</td>
										<td class="py-1 pe-2 text-end whitespace-nowrap">{{ row.qty_stok }} {{ row.stock_uom || "" }}</td>
										<td class="py-1 text-end">{{ row.jobs }}</td>
									</tr>
								</tbody>
							</table>
							<p v-else class="text-xs text-gray-500">
								{{ __("Tanpa rincian tinta: format brand ini hanya mencatat job.") }}
							</p>
							<details class="text-xs">
								<summary class="cursor-pointer text-gray-700">
									{{ __("Daftar job ({0})", [entry.daftar_job_total]) }}
								</summary>
								<table class="w-full mt-1">
									<thead class="text-gray-500 border-b border-gray-200">
										<tr>
											<th class="py-1 pe-2 text-start">{{ __("No. Job") }}</th>
											<th class="py-1 pe-2 text-start">{{ __("Waktu") }}</th>
											<th class="py-1 pe-2 text-start">{{ __("Warna") }}</th>
											<th class="py-1 pe-2 text-end">{{ __("Kaleng") }}</th>
											<th class="py-1 pe-2 text-start">{{ __("Nota") }}</th>
											<th class="py-1 text-start">{{ __("No. Upload") }}</th>
										</tr>
									</thead>
									<tbody>
										<tr v-for="job in entry.daftar_job" :key="job.no_job" class="border-b border-gray-50">
											<td class="py-1 pe-2">{{ job.no_job }}</td>
											<td class="py-1 pe-2 whitespace-nowrap">{{ job.waktu }}</td>
											<td class="py-1 pe-2">{{ job.warna }}</td>
											<td class="py-1 pe-2 text-end">{{ job.kaleng }}</td>
											<td class="py-1 pe-2">{{ job.sales_invoice || "-" }}</td>
											<td class="py-1">{{ job.impor }}</td>
										</tr>
									</tbody>
								</table>
							</details>
						</div>
					</div>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import { confirmAction } from "@/composables/useConfirm";
import { call } from "@/utils/apiWrapper";
import { Button, Dialog } from "frappe-ui";
import { computed, ref, watch } from "vue";
import TuangTintaPanel from "./TuangTintaPanel.vue";
import OpnameKanisterPanel from "./OpnameKanisterPanel.vue";

const METHOD = "nextend.pemakaian_tinta";
const IMPORT = "nextend.tinting_import.api";
const GLOBAL = "nextend.tinting_import.template_global";
const MANUAL = "__manual__";
const ROW_CLASS = { error: "bg-red-50", warning: "bg-yellow-50", ok: "" };
const TABS = [
	{ key: "tuang", label: "Tuang" },
	{ key: "opname", label: "Opname" },
	{ key: "upload", label: "Upload" },
	{ key: "riwayat", label: "Riwayat" },
	{ key: "laporan", label: "Laporan" },
];
const MATCH_CLASS = { "Tanpa Nota": "bg-yellow-50", "Selisih Biaya": "bg-yellow-50" };
// Urutan = yang perlu dicek dulu di atas. Hanya status yang muncul di file ini yang ditampilkan.
const MATCH_STATUS = [
	["Tanpa Nota", "mesin mengaduk cat ini, tapi belum ada nota dengan No. Job-nya. Cek apakah belum dibayar, lupa atau salah ketik No. Job. Tidak menghalangi Ajukan."],
	["Selisih Biaya", "notanya ada, tapi HPP tinta hasil hitung mesin (jumlah tinta x harga stok) berbeda dengan HPP tinta di nota. Cek formula atau tinta di nota."],
	["Menunggu Nota", "notanya masih draft, belum dibayar. Berubah sendiri setelah nota selesai."],
	["Cocok", "notanya ada dan HPP tinta dari mesin sama dengan nota."],
	["Tanpa Biaya", "notanya ada; rincian tinta atau harga tintanya belum lengkap, jadi biaya tidak dibandingkan."],
	["Penyesuaian", "koreksi atau tambahan tinta dari mesin, bukan penjualan baru, jadi tidak dicari notanya."],
];
const STATUS_CLASS = {
	Diajukan: "bg-blue-100 text-blue-700",
	Tercatat: "bg-blue-100 text-blue-700",
	Memproses: "bg-orange-100 text-orange-700",
	"Ada Pending": "bg-yellow-100 text-yellow-800",
	Selesai: "bg-green-100 text-green-700",
	Ditolak: "bg-red-100 text-red-700",
	Gagal: "bg-red-100 text-red-700",
	Dibatalkan: "bg-gray-200 text-gray-600",
};

const props = defineProps({
	modelValue: Boolean,
	warehouses: { type: Array, default: () => [] },
	defaultWarehouse: { type: String, default: "" },
	// Tab shown when the dialog opens (tuang, opname, upload, riwayat, laporan)
	initialTab: { type: String, default: "tuang" },
});
const emit = defineEmits(["update:modelValue"]);

const show = ref(props.modelValue);
const warehouse = ref("");
// Upload dilakukan tiap sore: satu tanggal, dikirim sebagai periode dari = sampai.
const tanggal = ref(today());
const periodeDari = computed(() => tanggal.value);
const periodeSampai = computed(() => tanggal.value);
const fileDipilih = ref(null);
// "f:<format>" = file mesin, "m:<brand>" = template global brand itu.
const pilihan = ref("");
// Filter tab Riwayat: null = semua brand.
const riwayatDari = ref("");
const riwayatSampai = ref("");
const riwayatBrand = ref(null);
const fileUrl = ref("");
const fileInput = ref(null);
const preview = ref(null);
const previewing = ref(false);
const submitting = ref(false);
const error = ref("");
const historyError = ref("");
const tab = ref("upload");
const uploads = ref([]);
const loadingList = ref(false);
const cancelling = ref("");
const detail = ref(null);
const detailLoading = ref("");
const brandInfo = ref([]);
const formats = ref([]);
// null = not chosen yet; "" = tinta without a brand.
const brand = ref(null);
const format = ref(MANUAL);
const report = ref(null);
const reportDari = ref(today());
const reportSampai = ref(today());
const reportBrand = ref("");
const reportError = ref("");
const loadingReport = ref(false);
const matchLegend = computed(() => {
	const counts = {};
	for (const job of preview.value?.jobs || []) counts[job.status_cocok] = (counts[job.status_cocok] || 0) + 1;
	return MATCH_STATUS.filter(([status]) => counts[status]).map(([status, text]) => ({
		status,
		text,
		count: counts[status],
	}));
});
const reportBrands = computed(() => [...new Set(formats.value.map((machine) => machine.brand))].sort());

// Template manual hanya untuk brand yang belum punya format file mesin aktif.
// Urut per brand (tanpa brand paling akhir), file mesin sebelum template manual.
const pilihanFormat = computed(() =>
	[
		...formats.value.map((machine) => ({
			value: `f:${machine.name}`,
			brand: machine.brand || "",
			label: `${brandLabel(machine.brand || "")} — ${__("File mesin {0}", [machine.name])}`,
		})),
		...brandInfo.value
			.filter((info) => !info.mesin_sejak)
			.map((info) => ({
				value: `m:${info.brand}`,
				brand: info.brand,
				label: `${brandLabel(info.brand)} — ${__("Template global")}`,
			})),
	].sort(
		(a, b) =>
			Number(!a.brand) - Number(!b.brand) ||
			a.brand.localeCompare(b.brand) ||
			Number(a.value.startsWith("m:")) - Number(b.value.startsWith("m:"))
	)
);
const semuaBrand = computed(() =>
	[...new Set([...brandInfo.value.map((info) => info.brand), ...formats.value.map((m) => m.brand || "")])].sort(
		(a, b) => Number(!a) - Number(!b) || a.localeCompare(b)
	)
);
const bisaProses = computed(() => Boolean(pilihan.value && tanggal.value && fileDipilih.value));

const selectedFormat = computed(() => formats.value.find((machine) => machine.name === format.value));

// Template isian manual tersedia untuk semua brand, juga yang diunggah lewat file mesin.
const brandTemplate = computed(() =>
	format.value === MANUAL ? brand.value : selectedFormat.value ? selectedFormat.value.brand || "" : null
);
const templateUrl = computed(
	() =>
		`/api/method/${GLOBAL}.download_template?warehouse=${encodeURIComponent(warehouse.value)}` +
		`&brand=${encodeURIComponent(brandTemplate.value ?? "")}`
);

watch(
	() => props.modelValue,
	(value) => {
		show.value = value;
		if (value) {
			warehouse.value = props.warehouses.includes(props.defaultWarehouse)
				? props.defaultWarehouse
				: props.warehouses[0] || "";
			tab.value = props.initialTab;
			resetUpload();
			loadUploads();
		}
	}
);
watch(show, (value) => emit("update:modelValue", value));
watch(warehouse, () => {
	resetUpload();
	report.value = null;
	loadUploads();
});
watch([riwayatDari, riwayatSampai, riwayatBrand], () => loadUploads());
watch(pilihan, (value) => {
	format.value = value.startsWith("f:") ? value.slice(2) : MANUAL;
	brand.value = value.startsWith("m:") ? value.slice(2) : null;
	resetUpload();
});
// Hasil proses berlaku untuk tanggal itu saja: ganti tanggal = proses ulang.
watch(tanggal, () => {
	preview.value = null;
	fileUrl.value = "";
});

function today() {
	const now = new Date();
	const pad = (value) => String(value).padStart(2, "0");
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

async function loadReport() {
	loadingReport.value = true;
	reportError.value = "";
	try {
		report.value = await call(`${IMPORT}.report`, {
			warehouse: warehouse.value,
			periode_dari: reportDari.value,
			periode_sampai: reportSampai.value,
			brand: reportBrand.value || null,
		});
	} catch (err) {
		report.value = null;
		reportError.value = messageOf(err);
	} finally {
		loadingReport.value = false;
	}
}

function readsTinta(machine) {
	return machine?.jenis_proses === "Rincian Tinta";
}

function processLabel(machine) {
	return readsTinta(machine) ? __("riwayat dengan rincian tinta") : __("riwayat tanpa rincian tinta");
}

function money(value) {
	return Number(value || 0).toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

function previousRow(index) {
	return index ? preview.value.sheet.rows[index - 1].row_no : preview.value.sheet.baris_header;
}

function brandLabel(name) {
	return name || __("(Tanpa Brand)");
}

function messageOf(err) {
	return err?.messages?.join("\n") || err?.message || String(err);
}

async function loadUploads() {
	if (!warehouse.value) return;
	loadingList.value = true;
	historyError.value = "";
	try {
		const [list, names, machines] = await Promise.all([
			call(`${METHOD}.list_uploads`, {
				warehouse: warehouse.value,
				...(riwayatDari.value ? { periode_dari: riwayatDari.value } : {}),
				...(riwayatSampai.value ? { periode_sampai: riwayatSampai.value } : {}),
				...(riwayatBrand.value === null ? {} : { brand: riwayatBrand.value }),
			}),
			call(`${METHOD}.get_template_brand_info`, { warehouse: warehouse.value }),
			call(`${IMPORT}.get_formats`, { warehouse: warehouse.value }),
		]);
		uploads.value = list || [];
		brandInfo.value = names || [];
		formats.value = machines || [];
		const values = pilihanFormat.value.map((opsi) => opsi.value);
		if (!values.includes(pilihan.value)) pilihan.value = values.length === 1 ? values[0] : "";
	} catch (err) {
		error.value = historyError.value = messageOf(err);
	} finally {
		loadingList.value = false;
	}
}

function resetUpload() {
	fileUrl.value = "";
	fileDipilih.value = null;
	preview.value = null;
	error.value = "";
	if (fileInput.value) fileInput.value.value = "";
}

async function uploadFile(file) {
	const form = new FormData();
	form.append("file", file, file.name);
	form.append("is_private", "1");
	const response = await fetch("/api/method/upload_file", {
		method: "POST",
		body: form,
		headers: { "X-Frappe-CSRF-Token": window.csrf_token || "" },
	});
	const data = await response.json();
	if (!response.ok) throw new Error(data?.exception || __("Upload gagal"));
	return data.message.file_url;
}

function onFileChosen(event) {
	fileDipilih.value = event.target.files?.[0] || null;
	fileUrl.value = "";
	preview.value = null;
	error.value = "";
}

async function proses() {
	if (!bisaProses.value || previewing.value) return;
	previewing.value = true;
	error.value = "";
	try {
		if (!fileUrl.value) fileUrl.value = await uploadFile(fileDipilih.value);
	} catch (err) {
		error.value = messageOf(err);
		previewing.value = false;
		return;
	}
	await runPreview();
}

async function runPreview() {
	previewing.value = true;
	error.value = "";
	try {
		preview.value =
			format.value === MANUAL
				? await call(`${GLOBAL}.preview`, {
						warehouse: warehouse.value,
						brand: brand.value,
						tanggal: tanggal.value,
						file_url: fileUrl.value,
					})
				: await call(`${IMPORT}.preview`, {
						format_name: format.value,
						warehouse: warehouse.value,
						file_url: fileUrl.value,
						periode_dari: periodeDari.value,
						periode_sampai: periodeSampai.value,
					});
	} catch (err) {
		preview.value = null;
		error.value = messageOf(err);
	} finally {
		previewing.value = false;
	}
}

async function submitUpload() {
	submitting.value = true;
	try {
		if (format.value === MANUAL) {
			await call(`${GLOBAL}.submit`, {
				warehouse: warehouse.value,
				brand: brand.value,
				tanggal: tanggal.value,
				file_url: fileUrl.value,
			});
		} else {
			await call(`${IMPORT}.submit`, {
				format_name: format.value,
				warehouse: warehouse.value,
				file_url: fileUrl.value,
				periode_dari: periodeDari.value,
				periode_sampai: periodeSampai.value,
			});
		}
		resetUpload();
		tanggal.value = today();
		await loadUploads();
		// Setelah Ajukan, SPG langsung melihat status uploadnya.
		tab.value = "riwayat";
	} catch (err) {
		error.value = messageOf(err);
	} finally {
		submitting.value = false;
	}
}

async function toggleDetail(name) {
	if (detail.value?.name === name) {
		detail.value = null;
		return;
	}
	detailLoading.value = name;
	historyError.value = "";
	try {
		detail.value = await call(`${IMPORT}.detail_impor`, { name });
	} catch (err) {
		historyError.value = messageOf(err);
	} finally {
		detailLoading.value = "";
	}
}

async function cancelUpload(upload) {
	const name = upload.name;
	if (!(await confirmAction({ title: __("Batalkan upload {0}? Periodenya bisa diupload ulang.", [name]), danger: true }))) return;
	cancelling.value = name;
	historyError.value = "";
	try {
		// Upload file mesin / template global = Impor Mesin Tinting; template manual = Pemakaian Tinta.
		const riwayat = ["File Mesin", "Template Global"].includes(upload.sumber);
		await call(riwayat ? `${IMPORT}.cancel_history` : `${METHOD}.cancel_upload`, { name });
		detail.value = null;
		await loadUploads();
	} catch (err) {
		historyError.value = messageOf(err);
	} finally {
		cancelling.value = "";
	}
}
</script>
