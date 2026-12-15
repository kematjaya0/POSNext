<template>
	<div class="flex flex-col gap-4 p-4 text-[#36414C]" data-test="kaskecil-page">
		<div v-if="kk.memuat && !kk.context.cabang?.length" class="flex flex-col gap-3" data-test="kaskecil-skeleton" aria-hidden="true">
			<SkeletonBlock height="196px" radius="16px" />
			<SkeletonBlock height="52px" radius="12px" />
			<SkeletonBlock v-for="n in 3" :key="n" height="64px" radius="12px" />
		</div>

		<div v-else-if="offline" class="py-10 text-center text-sm text-[#5F6B78]" data-test="kaskecil-offline">
			{{ __("Kas kecil butuh internet. Sambungkan HP lalu buka lagi halaman ini.") }}
		</div>

		<div v-else-if="!kk.context.cabang?.length" class="py-10 text-center text-sm text-[#5F6B78]" data-test="kaskecil-bukan">
			{{ kk.error || __("Anda bukan kepala toko atau wakil cabang mana pun.") }}
		</div>

		<template v-else>
			<!-- Branch pick: only for a head covering several branches -->
			<div v-if="kk.context.cabang.length > 1">
				<label for="kk-cabang" class="sr-only">{{ __("Cabang") }}</label>
				<select
					id="kk-cabang"
					v-model="kk.form.cabang"
					class="h-12 w-full rounded-xl border border-[#ECEEF1] bg-white px-3 text-[15px] font-semibold"
					data-test="kk-cabang"
					@change="kk.loadRows()"
				>
					<option v-for="cab in kk.context.cabang" :key="cab.warehouse_group" :value="cab.warehouse_group">
						{{ cab.label || cab.warehouse_group }}
					</option>
				</select>
			</div>

			<!-- ===== Saldo panel ===== -->
			<section class="rounded-2xl bg-[#B83A23] p-4 text-white" data-test="kk-saldo">
				<div class="flex items-center justify-between gap-2">
					<span class="flex min-w-0 items-center gap-2 text-sm opacity-90">
						<MobileIcon name="wallet" class="h-4 w-4 shrink-0" />
						<span class="truncate">{{ kk.cabangAktif?.label || kk.form.cabang }}</span>
					</span>
					<span class="shrink-0 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold" data-test="kk-status">
						{{ statusPeriode }}
					</span>
				</div>
				<p class="mt-3 text-xs opacity-80">{{ kk.beku ? __("Uang dihitung saat tutup") : kk.terkunciSetor ? __("Dana yang bisa dipakai") : __("Saldo seharusnya di tangan") }}</p>
				<p class="text-[32px] font-extrabold leading-tight tabular-nums" data-test="kk-saldo-angka">
					Rp {{ formatNumber(kk.beku ? kk.beku.uang_dihitung : kk.terkunciSetor ? 0 : kk.saldo.seharusnya) }}
				</p>
				<p v-if="kk.beku" class="text-xs font-semibold" data-test="kk-saldo-beku">
					{{ __("Dibekukan sampai accounting selesai memeriksa") }}
				</p>
				<p v-else-if="kk.terkunciSetor" class="text-xs font-semibold" data-test="kk-saldo-belum-serah">
					{{ __("Rp {0} belum diserahkan ke accounting", [formatNumber(kk.jumlahSetorMenunggu)]) }}
				</p>
				<p v-else class="text-xs opacity-80">{{ __("Tunai + saldo rekening kas kecil") }}</p>

				<div v-if="kk.plafonAktif" class="mt-3">
					<div class="h-1.5 overflow-hidden rounded-full bg-white/25" role="presentation">
						<div class="h-full rounded-full bg-white" :style="{ width: `${persenPlafon}%` }"></div>
					</div>
					<p class="mt-1 text-[11px] opacity-90">
						{{ __("{0}% dari plafon Rp {1}", [persenPlafon, formatNumber(kk.plafonAktif)]) }}
					</p>
				</div>

				<div v-if="kk.periodeName" class="mt-3 grid grid-cols-2 gap-2">
					<div class="rounded-xl bg-white/15 px-3 py-2">
						<p class="text-[11px] opacity-90">{{ __("Dana masuk") }}</p>
						<p class="text-sm font-bold tabular-nums" data-test="kk-masuk">Rp {{ formatNumber(danaMasuk) }}</p>
					</div>
					<div class="rounded-xl bg-white/15 px-3 py-2">
						<p class="text-[11px] opacity-90">{{ __("Terpakai") }}</p>
						<p class="text-sm font-bold tabular-nums" data-test="kk-terpakai">Rp {{ formatNumber(terpakai) }}</p>
					</div>
				</div>
			</section>

			<!-- ===== Actions ===== -->
			<div v-if="kk.bolehCatat || kk.bolehAjukanDana" class="flex flex-col gap-2">
				<button
					v-if="kk.bolehCatat"
					type="button"
					class="flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-[#DC4C31] text-base font-semibold text-white active:bg-[#B83A23]"
					data-test="kk-catat"
					@click="bukaCatat()"
				>
					<MobileIcon name="plus" class="h-5 w-5" />{{ __("Catat pengeluaran") }}
				</button>
				<div class="grid gap-2" :class="kk.bolehCatat && kk.bolehAjukanDana ? 'grid-cols-2' : 'grid-cols-1'">
					<button
						v-if="kk.bolehAjukanDana"
						type="button"
						class="flex items-center justify-center gap-2 rounded-xl text-sm font-semibold disabled:opacity-50"
						:class="
							kk.bolehCatat
								? 'min-h-[48px] border border-[#ECEEF1] bg-white active:bg-gray-50'
								: 'min-h-[52px] bg-[#DC4C31] text-base text-white active:bg-[#B83A23]'
						"
						:disabled="kk.sisaJatah <= 0"
						data-test="ajukan-buka"
						@click="kk.ajukanBuka = true"
					>
						<MobileIcon name="arrow-down-circle" class="h-4 w-4" :class="kk.bolehCatat ? 'text-[#B83A23]' : ''" />{{ __("Ajukan dana") }}
					</button>
					<button
						v-if="kk.bolehCatat"
						type="button"
						class="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#ECEEF1] bg-white text-sm font-semibold active:bg-gray-50"
						data-test="kk-tutup"
						@click="bukaTutup"
					>
						<MobileIcon name="lock" class="h-4 w-4 text-[#B83A23]" />{{ __("Tutup kas") }}
					</button>
				</div>
				<p v-if="kk.bolehAjukanDana && kk.sisaJatah <= 0" class="text-xs text-[#5F6B78]" data-test="kk-plafon-penuh">
					{{ __("Saldo sudah mencapai plafon Rp {0}, jadi belum bisa mengajukan dana.", [formatNumber(kk.plafonAktif)]) }}
				</p>
			</div>

			<p
				v-if="kk.dikembalikan"
				class="rounded-2xl border border-[#ECEEF1] bg-white px-4 py-3 text-sm text-[#5F6B78]"
				data-test="kk-dikembalikan-info"
			>
				{{ __("Dana kas kecil sudah dikembalikan ke accounting. Ajukan dana bila toko butuh kas kecil lagi.") }}
			</p>

			<!-- ===== Perlu Anda kerjakan / info ===== -->
			<section v-if="adaPemberitahuan" class="flex flex-col gap-2" data-test="kk-perlu">
				<p
					v-if="kk.beku"
					class="rounded-2xl border border-[#F3D9A4] bg-[#FFF8E6] px-4 py-3 text-xs font-semibold text-[#7A5200]"
					data-test="kk-beku"
				>
					{{ kk.alasanBeku }}
				</p>
				<h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">{{ __("Perlu perhatian") }}</h2>

				<div
					v-for="m in kk.menunggu"
					:key="m.name"
					class="flex items-center gap-3 rounded-2xl border border-[#F3D9A4] bg-[#FFF8E6] px-4 py-3"
					data-test="kk-menunggu"
				>
					<div class="min-w-0 flex-1">
						<p class="text-[15px] font-semibold text-[#5C3D00]">Rp {{ formatNumber(m.jumlah) }}</p>
						<p class="text-xs text-[#7A5200]">{{ __("Dana dari accounting. Terima saat uang sudah sampai.") }}</p>
					</div>
					<button
						type="button"
						class="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#DC4C31] px-4 text-sm font-semibold text-white active:bg-[#B83A23] disabled:opacity-50"
						:disabled="kk.saving || !!kk.beku"
						@click="terima(m)"
					>
						{{ __("Terima") }}
					</button>
				</div>

				<div
					v-for="m in kk.setorMenunggu"
					:key="m.name"
					class="rounded-2xl border border-[#F3D9A4] bg-[#FFF8E6] px-4 py-3"
					data-test="kk-setor"
				>
					<p class="text-[15px] font-semibold text-[#5C3D00]">
						{{ __("Serahkan Rp {0} ke accounting", [formatNumber(m.jumlah)]) }}
					</p>
					<p class="text-xs text-[#7A5200]">
						{{ __("Hasil validasi periode {0}: dana kas kecil dikembalikan. Accounting yang menandai sudah diterima.", [m.periode]) }}
					</p>
					<p class="mt-1 text-xs font-semibold text-[#7A5200]" data-test="kk-kunci">
						{{ __("Catat, tutup kas, dan ajukan dana dibuka lagi setelah accounting menerima uangnya.") }}
					</p>
				</div>

				<div v-if="kk.pengajuan" class="rounded-2xl border border-[#ECEEF1] bg-white px-4 py-3" data-test="pengajuan-kartu">
					<div class="flex items-start justify-between gap-2">
						<p class="text-[15px] font-semibold" data-test="pengajuan-judul">{{ kk.pengajuanJudul }}</p>
						<span class="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="chipPengajuan">
							{{ labelPengajuan }}
						</span>
					</div>
					<p v-if="kk.pengajuan.alasan && kk.pengajuan.status === 'Diajukan'" class="mt-1 text-xs text-[#5F6B78]">
						{{ __("Alasan Anda") }}: {{ kk.pengajuan.alasan }}
					</p>
					<p
						v-if="kk.pengajuan.status === 'Ditolak' && kk.pengajuan.catatan"
						class="mt-1 whitespace-pre-wrap text-xs text-[#8F2C1A]"
						data-test="pengajuan-alasan-tolak"
					>
						{{ __("Alasan accounting") }}: {{ kk.pengajuan.catatan }}
					</p>
					<p v-if="kk.pengajuan.status === 'Menunggu'" class="mt-1 text-xs text-[#5F6B78]">
						<span v-if="kk.pengajuan.catatan">{{ __("Catatan accounting") }}: {{ kk.pengajuan.catatan }}. </span>
						<span v-if="kk.pengajuan.no_referensi">{{ __("No. referensi") }} {{ kk.pengajuan.no_referensi }}. </span>
						<span v-if="kk.pengajuan.tanggal_bayar">{{ __("Dibayar tanggal") }} {{ kk.pengajuan.tanggal_bayar }}.</span>
					</p>
					<button
						v-if="kk.pengajuan.status === 'Diajukan'"
						type="button"
						class="mt-2 min-h-[44px] text-sm font-semibold text-[#B83A23] disabled:opacity-50"
						:disabled="kk.ajukanBusy"
						data-test="pengajuan-batalkan"
						@click="kk.batalkanPengajuan(confirmAction)"
					>
						{{ __("Batalkan pengajuan") }}
					</button>
					<p v-if="kk.ajukanError && !kk.ajukanBuka" class="mt-1 whitespace-pre-wrap text-xs text-[#8F2C1A]">
						{{ kk.ajukanError }}
					</p>
				</div>

				<div
					v-if="kk.perbaikanRows.length"
					class="rounded-2xl border border-[#F3D9A4] bg-[#FFF8E6] px-4 py-3"
					data-test="kk-perbaikan"
				>
					<p class="flex items-center gap-2 text-[15px] font-semibold text-[#5C3D00]">
						<MobileIcon name="alert" class="h-4 w-4 shrink-0" />
						{{ __("{0} pengeluaran perlu diperbaiki", [kk.perbaikanRows.length]) }}
					</p>
					<button
						v-for="row in kk.perbaikanRows"
						:key="row.name"
						type="button"
						class="mt-2 flex w-full items-center gap-3 rounded-xl bg-white px-3 py-2.5 text-start active:bg-gray-50"
						@click="bukaCatat(row)"
					>
						<span class="min-w-0 flex-1">
							<span class="flex justify-between gap-2 text-sm font-semibold">
								<span class="truncate">{{ row.jenis }}</span>
								<span class="tabular-nums">Rp {{ formatNumber(row.total) }}</span>
							</span>
							<span class="block text-xs text-[#7A5200]">{{ row.catatan_validasi }}</span>
						</span>
						<MobileIcon name="chevron-right" class="h-4 w-4 shrink-0 text-gray-400" />
					</button>
					<button
						type="button"
						class="mt-3 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#DC4C31] text-sm font-semibold text-white active:bg-[#B83A23] disabled:opacity-50"
						:disabled="kk.saving"
						@click="kk.ajukanUlang()"
					>
						{{ __("Ajukan ulang ke accounting") }}
					</button>
				</div>

				<div v-if="kk.ditolakRows.length" class="rounded-2xl border border-[#F1C2B8] bg-[#FBE4E0] px-4 py-3 text-[#8F2C1A]">
					<p class="text-[15px] font-semibold">{{ __("Ditolak accounting: tidak memotong saldo, kembalikan uangnya ke kas kecil") }}</p>
					<p v-for="row in kk.ditolakRows" :key="row.name" class="mt-1 text-xs">
						{{ row.jenis }} Rp {{ formatNumber(row.total) }}
						<span v-if="row.catatan_validasi">({{ __("alasan") }}: {{ row.catatan_validasi }})</span>
					</p>
				</div>

				<div
					v-if="kk.cabangAktif && !kk.cabangAktif.ada_pengaturan"
					class="rounded-2xl border border-[#F3D9A4] bg-[#FFF8E6] px-4 py-3 text-[#5C3D00]"
					data-test="ajukan-belum-diatur"
				>
					<p class="text-[15px] font-semibold">
						{{ __("Kas kecil cabang {0} belum diatur", [kk.cabangAktif.label || kk.cabangAktif.warehouse_group]) }}
					</p>
					<p class="mt-1 text-xs text-[#7A5200]">
						{{ __("Plafon dan akun kas kecil cabang ini belum diisi accounting, jadi dana belum bisa diajukan. Minta accounting mengisi cabang ini di Pengaturan Pengeluaran Kas.") }}
					</p>
				</div>

				<p
					v-if="!kk.periodeName && !kk.beku && kk.cabangAktif?.ada_pengaturan && !kk.pengajuan"
					class="rounded-2xl border border-[#ECEEF1] bg-white px-4 py-3 text-sm text-[#5F6B78]"
				>
					{{ __("Belum ada dana. Tekan Ajukan dana untuk meminta dana awal ke accounting.") }}
				</p>
			</section>

			<p
				v-if="kk.error"
				class="whitespace-pre-wrap rounded-xl bg-[#FBE4E0] px-3 py-2.5 text-sm text-[#8F2C1A]"
				role="alert"
				data-test="kk-error"
			>
				{{ kk.error }}
			</p>

			<!-- ===== Pengeluaran periode ini ===== -->
			<section v-if="kk.periodeName" class="flex flex-col gap-2" data-test="kk-daftar">
				<div class="flex items-baseline justify-between px-1">
					<h2 class="text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">{{ __("Pengeluaran periode ini") }}</h2>
					<span v-if="kk.rows.length" class="text-xs text-[#5F6B78]">
						{{ __("{0} transaksi", [kk.rows.length]) }}
					</span>
				</div>

				<div v-if="!kk.rows.length" class="flex flex-col items-center gap-2 rounded-2xl border border-[#ECEEF1] bg-white px-4 py-8 text-center" data-test="kk-kosong">
					<span class="flex h-11 w-11 items-center justify-center rounded-full bg-[#FBEDEA] text-[#B83A23]">
						<MobileIcon name="file-text" class="h-5 w-5" />
					</span>
					<p class="text-sm font-semibold">{{ __("Belum ada pengeluaran") }}</p>
					<p class="text-xs text-[#5F6B78]">{{ __("Setiap uang keluar dari kas kecil dicatat di sini beserta foto notanya.") }}</p>
				</div>

				<div v-else class="divide-y divide-[#ECEEF1] overflow-hidden rounded-2xl border border-[#ECEEF1] bg-white">
					<button
						v-for="row in barisTerbaru"
						:key="row.name"
						type="button"
						class="flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-start active:bg-gray-50"
						data-test="kk-baris"
						@click="detail = row"
					>
						<span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FBEDEA] text-[#B83A23]">
							<MobileIcon name="file-text" class="h-5 w-5" />
						</span>
						<span class="min-w-0 flex-1">
							<span class="block truncate text-[15px] font-semibold">{{ row.jenis }}</span>
							<span class="block truncate text-xs text-[#5F6B78]">
								{{ tanggal(row.posting_date) }} · {{ row.penerima }}
							</span>
						</span>
						<span class="flex shrink-0 flex-col items-end gap-1">
							<span class="text-[15px] font-semibold tabular-nums">Rp {{ formatNumber(row.total) }}</span>
							<span class="rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="chipValidasi(row.status_validasi)">
								{{ labelValidasi(row.status_validasi) }}
							</span>
						</span>
					</button>
				</div>
			</section>

			<!-- ===== Riwayat periode ===== -->
			<section v-if="kk.riwayat.length" class="flex flex-col gap-2" data-test="kk-riwayat">
				<h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">{{ __("Riwayat periode") }}</h2>
				<div class="divide-y divide-[#ECEEF1] overflow-hidden rounded-2xl border border-[#ECEEF1] bg-white">
					<button
						v-for="p in kk.riwayat"
						:key="p.name"
						type="button"
						class="flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-start active:bg-gray-50"
						data-test="kk-riwayat-baris"
						@click="riwayatDipilih = p"
					>
						<span class="flex min-w-0 flex-1 flex-col items-start gap-1">
							<span class="block truncate text-[15px] font-semibold">{{ rentangPeriode(p) }}</span>
							<span class="rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="chipPeriode(p)">
								{{ labelPeriode(p) }}
							</span>
						</span>
						<span class="shrink-0 text-end">
							<span class="block text-[15px] font-semibold tabular-nums">Rp {{ formatNumber(p.total_pengeluaran) }}</span>
							<span class="block text-xs text-[#5F6B78]">{{ __("pengeluaran") }}</span>
						</span>
						<MobileIcon name="chevron-right" class="h-4 w-4 shrink-0 text-gray-400" />
					</button>
				</div>
			</section>
		</template>

		<!-- ===== Sheets ===== -->
		<Teleport to="body">
			<BottomSheet v-model="catatBuka" test-prefix="catat" labelledby="catat-judul" z-class="z-[450]">
				<KasKecilCatatSheet v-if="catatBuka" :kk="kk" @close="catatBuka = false" />
			</BottomSheet>
			<BottomSheet v-model="tutupBuka" test-prefix="tutup" labelledby="tutup-judul" z-class="z-[450]">
				<KasKecilTutupSheet v-if="tutupBuka" :kk="kk" @close="tutupBuka = false" />
			</BottomSheet>
			<BottomSheet v-model="kk.ajukanBuka" test-prefix="ajukan" z-class="z-[450]">
				<KasKecilAjukanForm
					mobile
					:plafon="kk.plafonAktif"
					:sisa-jatah="kk.sisaJatah"
					:busy="kk.ajukanBusy"
					:error="kk.ajukanError"
					@submit="kk.ajukanDana"
					@cancel="kk.tutupAjukan()"
				/>
			</BottomSheet>
			<BottomSheet :model-value="!!detail" test-prefix="detail" labelledby="detail-judul" z-class="z-[450]" @update:model-value="detail = null">
				<div v-if="detail" class="flex flex-col gap-4 text-[#36414C]" data-test="kk-detail">
					<div class="flex items-start justify-between gap-2">
						<div class="min-w-0">
							<h2 id="detail-judul" class="text-lg font-bold">{{ detail.jenis }}</h2>
							<p class="text-xs text-[#5F6B78]">{{ tanggal(detail.posting_date) }} · {{ detail.name }}</p>
						</div>
						<span class="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="chipValidasi(detail.status_validasi)">
							{{ labelValidasi(detail.status_validasi) }}
						</span>
					</div>
					<p class="text-[28px] font-extrabold tabular-nums">Rp {{ formatNumber(detail.total) }}</p>
					<dl class="divide-y divide-[#ECEEF1] rounded-2xl border border-[#ECEEF1] text-sm">
						<div class="flex justify-between gap-3 px-4 py-2.5">
							<dt class="text-[#5F6B78]">{{ __("Cara bayar") }}</dt><dd class="font-medium">{{ detail.cara_bayar }}</dd>
						</div>
						<div class="flex justify-between gap-3 px-4 py-2.5">
							<dt class="text-[#5F6B78]">{{ __("Penerima") }}</dt><dd class="text-end font-medium">{{ detail.penerima }}</dd>
						</div>
						<div class="px-4 py-2.5">
							<dt class="text-[#5F6B78]">{{ __("Keterangan") }}</dt><dd class="mt-0.5 whitespace-pre-wrap">{{ detail.keterangan }}</dd>
						</div>
						<div v-if="detail.catatan_validasi" class="px-4 py-2.5">
							<dt class="text-[#5F6B78]">{{ __("Catatan accounting") }}</dt><dd class="mt-0.5 text-[#7A5200]">{{ detail.catatan_validasi }}</dd>
						</div>
					</dl>
					<a v-if="detail.bukti" :href="detail.bukti" target="_blank" rel="noopener" class="block overflow-hidden rounded-2xl border border-[#ECEEF1]">
						<img :src="detail.bukti" :alt="__('Foto bukti')" class="max-h-64 w-full object-cover" />
					</a>
					<div v-if="kk.bolehUbah(detail)" class="grid grid-cols-2 gap-2">
						<button
							type="button"
							class="min-h-[48px] rounded-xl border border-[#F1C2B8] text-sm font-semibold text-[#8F2C1A] active:bg-[#FBE4E0]"
							data-test="detail-hapus"
							@click="hapus(detail)"
						>
							{{ __("Hapus") }}
						</button>
						<button
							type="button"
							class="min-h-[48px] rounded-xl bg-[#DC4C31] text-sm font-semibold text-white active:bg-[#B83A23]"
							data-test="detail-ubah"
							@click="bukaCatat(detail)"
						>
							{{ __("Ubah") }}
						</button>
					</div>
				</div>
			</BottomSheet>
			<BottomSheet
				:model-value="!!riwayatDipilih"
				test-prefix="riwayat"
				labelledby="riwayat-judul"
				z-class="z-[450]"
				@update:model-value="riwayatDipilih = null"
			>
				<KasKecilRiwayatSheet
					v-if="riwayatDipilih"
					:key="riwayatDipilih.name"
					:periode="riwayatDipilih"
					:muat="kk.daftarPeriode"
					:tanggal="tanggal"
					:label-validasi="labelValidasi"
					:chip-validasi="chipValidasi"
				/>
			</BottomSheet>
		</Teleport>
	</div>
</template>

<script setup>
import BottomSheet from "@/components/mobile/BottomSheet.vue"
import MobileIcon from "@/components/mobile/MobileIcon.vue"
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import KasKecilCatatSheet from "@/components/mobile/kaskecil/KasKecilCatatSheet.vue"
import KasKecilRiwayatSheet from "@/components/mobile/kaskecil/KasKecilRiwayatSheet.vue"
import KasKecilTutupSheet from "@/components/mobile/kaskecil/KasKecilTutupSheet.vue"
import KasKecilAjukanForm from "@/components/sale/KasKecilAjukanForm.vue"
import { confirmAction } from "@/composables/useConfirm"
import { haptic } from "@/composables/useHaptics"
import { formatNumber, useKasKecil } from "@/composables/useKasKecil"
import { useToast } from "@/composables/useToast"
import { computed, onMounted, reactive, ref } from "vue"

// Kas Kecil for the head of store on the phone: balance panel, actions,
// what needs attention, then this period's expenses.
const props = defineProps({ offline: { type: Boolean, default: false } })
const emit = defineEmits(["saved"])

const kk = reactive(
	useKasKecil({ offline: () => props.offline, onSaved: () => emit("saved") }),
)
const { showSuccess } = useToast()
const catatBuka = ref(false)
const tutupBuka = ref(false)
const detail = ref(null)
const riwayatDipilih = ref(null)

onMounted(() => kk.open())

const STATUS_PERIODE = {
	Terbuka: __("Periode berjalan"),
	Diajukan: __("Menunggu accounting"),
	"Perlu Perbaikan": __("Perlu perbaikan"),
	Divalidasi: __("Selesai"),
	"Belum ada periode": __("Belum ada dana"),
}
const statusPeriode = computed(() => {
	if (kk.dikembalikan) return __("Dana dikembalikan")
	return STATUS_PERIODE[kk.statusTeks] || kk.statusTeks
})
const danaMasuk = computed(
	() =>
		Number(kk.cabangAktif?.saldo_awal || 0) +
		Number(kk.cabangAktif?.total_terima || 0),
)
const terpakai = computed(() => Number(kk.cabangAktif?.total_pengeluaran || 0))
const persenPlafon = computed(() => {
	if (!kk.plafonAktif || kk.terkunciSetor) return 0
	return Math.max(
		0,
		Math.min(100, Math.round((kk.saldo.seharusnya / kk.plafonAktif) * 100)),
	)
})
const barisTerbaru = computed(() => [...kk.rows].reverse())
const adaPemberitahuan = computed(
	() =>
		kk.menunggu.length ||
		kk.setorMenunggu.length ||
		kk.pengajuan ||
		kk.beku ||
		kk.perbaikanRows.length ||
		kk.ditolakRows.length ||
		(kk.cabangAktif && !kk.cabangAktif.ada_pengaturan) ||
		(!kk.periodeName && kk.cabangAktif?.ada_pengaturan),
)

const VALIDASI = {
	"": ["Belum diperiksa", "bg-[#F1F2F4] text-[#5F6B78]"],
	"Perlu Perbaikan": ["Perlu perbaikan", "bg-[#FFF4DB] text-[#7A5200]"],
	Diterima: ["Diterima", "bg-[#E3F4E8] text-[#1F6B3A]"],
	Ditolak: ["Ditolak", "bg-[#FBE4E0] text-[#8F2C1A]"],
}
const labelValidasi = (s) => __((VALIDASI[s || ""] || [s])[0])
const chipValidasi = (s) => (VALIDASI[s || ""] || VALIDASI[""])[1]

const labelPengajuan = computed(
	() =>
		({
			Diajukan: __("Diajukan"),
			Menunggu: __("Disetujui"),
			Ditolak: __("Ditolak"),
		})[kk.pengajuan?.status] || kk.pengajuan?.status,
)
const chipPengajuan = computed(
	() =>
		({
			Diajukan: "bg-[#FFF4DB] text-[#7A5200]",
			Menunggu: "bg-[#E3F4E8] text-[#1F6B3A]",
			Ditolak: "bg-[#FBE4E0] text-[#8F2C1A]",
		})[kk.pengajuan?.status] || "bg-[#F1F2F4] text-[#5F6B78]",
)

const fmtTanggal = new Intl.DateTimeFormat("id-ID", {
	day: "numeric",
	month: "short",
})
function tanggal(value) {
	if (!value) return ""
	const d = new Date(`${value}T00:00:00`)
	return Number.isNaN(d.getTime()) ? value : fmtTanggal.format(d)
}

function bukaCatat(row = null) {
	kk.error = ""
	kk.resetForm()
	if (row) kk.ubah(row)
	detail.value = null
	catatBuka.value = true
}

function bukaTutup() {
	kk.error = ""
	kk.tutupNominal = ""
	tutupBuka.value = true
}

// History list: a validated period still waiting on its follow-up money shows
// that, so the head sees there is one more step.
function labelPeriode(p) {
	const m = p.mutasi_tindak_lanjut
	if (p.status === "Divalidasi" && m?.status === "Menunggu")
		return m.jenis === "Kirim ke Cabang"
			? __("Dana menunggu diterima")
			: __("Serahkan dana")
	return STATUS_PERIODE[p.status] || p.status
}
function chipPeriode(p) {
	const menungguDana = p.mutasi_tindak_lanjut?.status === "Menunggu"
	if (p.status === "Divalidasi" && !menungguDana)
		return "bg-[#E3F4E8] text-[#1F6B3A]"
	return "bg-[#FFF4DB] text-[#7A5200]"
}
function rentangPeriode(p) {
	const awal = tanggal(p.tanggal_buka)
	const akhir = tanggal(p.tanggal_tutup)
	return awal && akhir ? `${awal} – ${akhir}` : awal || akhir || p.name
}

async function hapus(row) {
	if (await kk.hapus(row, confirmAction)) {
		detail.value = null
		showSuccess(__("Pengeluaran dihapus"))
	}
}

async function terima(mutasi) {
	if (await kk.terimaDana(mutasi)) {
		haptic(15)
		showSuccess(__("Dana Rp {0} diterima", [formatNumber(mutasi.jumlah)]))
	}
}
</script>
