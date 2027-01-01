<template>
	<div
		class="flex flex-col bg-gray-50 overflow-x-hidden"
		:inert="showOperations || undefined"
		:style="
			mobileRole
				? 'height: 100dvh; max-height: 100dvh'
				: 'height: 100vh; max-height: 100vh'
		"
	>
		<!-- Loading State -->
		<LoadingSpinner v-if="uiStore.isLoading" />

		<!-- Main App -->
		<template v-else>
			<!-- Header -->
			<POSHeader
				v-if="!mobileRole"
				:current-time="shiftStore.currentTime"
				:shift-duration="shiftStore.shiftDuration"
				:has-open-shift="shiftStore.hasOpenShift"
				:profile-name="shiftStore.profileName"
				:user-name="userName"
				:user-image="userImage"
				:is-offline="offlineStore.isOffline"
				:is-syncing="offlineStore.isSyncing"
				:pending-invoices-count="offlineStore.pendingInvoicesCount"
				:is-any-dialog-open="uiStore.isAnyDialogOpen || showOperations"
				:cache-syncing="itemStore.cacheSyncing"
				:cache-stats="itemStore.cacheStats"
				:stock-sync-active="isStockSyncActive"
				:is-refreshing="stockStore.refreshing"
				:silent-print-enabled="posSettingsStore.silentPrint"
				:qz-connected="qzConnected"
				@sync-click="handleSyncClick"
				@printer-click="openHistoryDialog"
				@refresh-click="handleRefresh"
				@clear-cache="handleClearCache"
				@logout="uiStore.showLogoutDialog = true"
			>
				<template #menu-items>
					<a
						v-if="shiftStore.isKepalaToko"
						href="/mutasi"
						target="_blank"
						rel="noopener noreferrer"
						data-test="menu-mutasi"
						class="flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-start text-sm text-gray-700 hover:bg-blue-50"
					>
						<FeatherIcon name="repeat" class="h-5 w-5" />
						<span>{{ __("Mutasi") }}</span>
					</a>
					<button
						v-if="operationsContext"
						type="button"
						data-test="menu-operasional"
						class="w-full min-h-11 text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 flex items-center gap-3"
						@click="showOperations = true"
					>
						<FeatherIcon name="clipboard" class="w-5 h-5" />
						<span>{{ __("Operasional") }}</span>
					</button>
					<button
						v-if="persetujuan.penyetuju"
						data-test="menu-persetujuan"
						@click="bukaPersetujuan"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-red-50 flex items-center gap-3 transition-colors"
					>
						<FeatherIcon name="check-square" class="w-5 h-5 text-red-600" />
						<span class="flex-1">{{ __("Perlu Persetujuan") }}</span>
						<span
							v-if="persetujuan.total"
							class="min-w-[1.25rem] rounded-full bg-red-500 px-1.5 text-center text-xs leading-5 text-white"
						>
							{{ persetujuan.total }}
						</span>
					</button>
					<button
						v-if="tintaUsage.allowed"
						@click="showPemakaianTintaDialog = true"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 flex items-center gap-3 transition-colors"
					>
						<span>{{ __("Tinta") }}</span>
					</button>
					<button
						v-if="kasKecil.allowed && !offlineStore.isOffline"
						@click="showKasKecilDialog = true"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 flex items-center gap-3 transition-colors"
					>
						<span>{{ __("Kas Kecil") }}</span>
					</button>
					<button
						v-if="shiftStore.hasOpenShift"
						data-test="menu-so-siap-kirim"
						@click="bukaSiapKirim"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-green-50 flex items-center gap-3 transition-colors"
					>
						<FeatherIcon name="truck" class="w-5 h-5 text-green-600" />
						<span class="flex-1">{{ __("SO Siap Kirim") }}</span>
						<span
							v-if="siapKirim.jumlah"
							class="min-w-[1.25rem] rounded-full bg-green-600 px-1.5 text-center text-xs leading-5 text-white"
						>
							{{ siapKirim.jumlah }}
						</span>
					</button>
					<button
						v-if="soAktifEnabled && !shiftStore.isSpgMode"
						@click="showAmbilPesananDialog = true"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-indigo-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-indigo-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
							/>
						</svg>
						<span class="flex-1">{{ __("Sales Order") }}</span>
						<span
							v-if="soAktifCount"
							class="min-w-[1.25rem] rounded-full bg-indigo-600 px-1.5 text-center text-xs leading-5 text-white"
						>
							{{ soAktifCount }}
						</span>
					</button>
					<button
						v-if="!shiftStore.isSpgMode"
						data-test="menu-transaksi-menunggu"
						@click="bukaMenunggu"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-amber-50 flex items-center gap-3 transition-colors"
					>
						<FeatherIcon name="clock" class="w-5 h-5 text-amber-600" />
						<span class="flex-1">{{ __("Transaksi Belum Selesai") }}</span>
						<span
							v-if="menunggu.jumlah"
							:class="[
								'min-w-[1.25rem] rounded-full px-1.5 text-center text-xs leading-5 text-white',
								menungguPerluAksi ? 'bg-red-500' : 'bg-amber-500',
							]"
						>
							{{ menunggu.jumlah }}
						</span>
					</button>
					<button
						v-if="!shiftStore.isSpgMode"
						@click="showTerimaTransferDialog = true"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-green-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-green-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"
							/>
						</svg>
						<span>{{ __("Terima Transfer") }}</span>
					</button>
					<button
						v-if="!shiftStore.isSpgMode"
						@click="showTransferShiftDialog = true"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-cyan-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-cyan-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
							/>
						</svg>
						<span>{{ __("Transfer Shift Ini") }}</span>
					</button>
					<button
						@click="showPanduanDialog = true"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-slate-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-slate-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
						<span>{{ __("Panduan") }}</span>
					</button>
					<template v-if="shiftStore.isSpgMode">
						<button
							v-if="shiftStore.isKepalaToko"
							@click="showDraftSoDialog = true"
							class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 flex items-center gap-3 transition-colors"
							data-test="menu-kt-so"
						>
							<FeatherIcon name="file-text" class="h-5 w-5 text-gray-500" />
							<span>{{ __("Sales Order") }}</span>
							<span
								v-if="draftSoCount > 0"
								class="ms-auto text-xs bg-teal-600 text-white px-1.5 py-0.5 rounded-full"
							>
								{{ draftSoCount }}
							</span>
						</button>
						<button
							@click="openPesananSaya"
							class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 flex items-center gap-3 transition-colors"
						>
							<span>{{ __("Pesanan Saya") }}</span>
							<span
								v-if="spgOrdersCount > 0"
								class="ms-auto text-xs bg-teal-600 text-white px-1.5 py-0.5 rounded-full"
							>
								{{ spgOrdersCount }}
							</span>
						</button>
						<button
							@click="openHistoryDialog"
							class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 flex items-center gap-3 transition-colors"
						>
							<span>{{ __("Invoice History") }}</span>
						</button>
						<button
							@click="showSpgShiftDialog = true"
							class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 flex items-center gap-3 transition-colors"
						>
							<span>{{ __("Ganti Shift Kasir") }}</span>
						</button>
					</template>
					<button
						v-if="shiftStore.hasOpenShift && !shiftStore.isSpgMode"
						@click="uiStore.showOpenShiftDialog = true"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-blue-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
						<span>{{ __("View Shift") }}</span>
					</button>
					<button
						v-if="canAccessShiftActions"
						@click="openDraftDialog"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-purple-50 flex items-center gap-3 transition-colors relative"
					>
						<svg
							class="w-5 h-5 text-purple-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
							/>
						</svg>
						<span>{{ __("Draft Invoices") }}</span>
						<span
							v-if="draftsStore.draftsCount > 0"
							class="ms-auto text-xs bg-purple-600 text-white px-1.5 py-0.5 rounded-full"
						>
							{{ draftsStore.draftsCount }}
						</span>
					</button>
					<button
						v-if="canAccessShiftActions"
						@click="openSpgQueueDialog"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-teal-50 flex items-center gap-3 transition-colors relative"
					>
						<svg
							class="w-5 h-5 text-teal-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
							/>
						</svg>
						<span>{{ __("Antrian Pesanan SPG") }}</span>
						<span
							v-if="spgQueueCount > 0"
							class="ms-auto text-xs bg-teal-600 text-white px-1.5 py-0.5 rounded-full"
						>
							{{ spgQueueCount }}
						</span>
					</button>
					<button
						v-if="canAccessShiftActions"
						@click="openHistoryDialog"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-indigo-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-indigo-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
							/>
						</svg>
						<span>{{ __("Invoice History") }}</span>
					</button>
					<button
						@click="navigateToShiftHistory"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-indigo-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-indigo-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
							/>
						</svg>
						<span>{{ __("Shift History") }}</span>
					</button>
					<button
						v-if="offlineStore.pendingInvoicesCount > 0"
						@click="
							uiStore.showOfflineInvoicesDialog = true;
							offlineStore.loadPendingInvoices();
						"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-orange-50 flex items-center gap-3 transition-colors relative"
					>
						<svg
							class="w-5 h-5 text-orange-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
						<span>{{ __("Offline Invoices") }}</span>
						<span
							class="ms-auto text-xs bg-orange-600 text-white px-1.5 py-0.5 rounded-full"
						>
							{{ offlineStore.pendingInvoicesCount }}
						</span>
					</button>
					<button
						v-if="kasusJumlah > 0"
						data-test="menu-pertanyaan-auditor"
						@click="bukaKasus()"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-orange-50 flex items-center gap-3 transition-colors"
					>
						<FeatherIcon name="shield" class="w-5 h-5 text-[#B83A23]" />
						<span class="flex-1">{{ __("Pertanyaan auditor") }}</span>
						<span class="min-w-[20px] rounded-full bg-[#C53030] px-1.5 text-center text-xs font-bold leading-5 text-white">
							{{ kasusJumlah }}
						</span>
					</button>
					<button
						v-if="shiftStore.isKepalaToko"
						data-test="menu-retur-barang"
						@click="bukaRetur"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-orange-50 flex items-center gap-3 transition-colors"
					>
						<FeatherIcon name="corner-up-left" class="w-5 h-5 text-[#B83A23]" />
						<span>{{ __("Retur barang") }}</span>
					</button>
					<hr class="my-1 border-gray-100" />
					<button
						@click="lockSession()"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-amber-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-amber-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
							/>
						</svg>
						<span>{{ __("Lock Screen") }}</span>
					</button>
				</template>
				<template #additional-actions>
					<button
						type="button"
						data-test="menu-change-password"
						class="flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-start text-sm text-gray-700 hover:bg-orange-50"
						@click="showChangePasswordDialog = true"
					>
						<FeatherIcon name="key" class="h-5 w-5 text-orange-600" />
						<span>{{ __("Ganti Password") }}</span>
					</button>
					<button
						v-if="canAccessShiftActions"
						@click="handleCloseShift()"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-orange-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-orange-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
						<span>{{ __("Close Shift") }}</span>
					</button>
				</template>
			</POSHeader>

			<!-- Kepala Toko / Wakil: cashier shift left open from before order mode -->
			<div
				v-if="!mobileRole && shiftStore.shiftLama"
				class="border-b border-gray-200 bg-white px-4 py-2"
			>
				<ShiftLamaNotice :shift="shiftStore.shiftLama" @tutup="tutupShiftLama" />
			</div>

			<!-- Kotak Persetujuan (nextend): banner selama ada antrean, sampai ditutup -->
			<div
				v-if="!mobileRole && persetujuan.total && persetujuan.total > bannerDitutupPada"
				class="flex items-center gap-3 border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800"
				data-test="banner-persetujuan"
			>
				<FeatherIcon name="bell" class="h-4 w-4 flex-shrink-0" />
				<span class="flex-1">
					{{ __("Ada {0} permohonan menunggu persetujuan Anda: {1}.", [persetujuan.total, rincianPersetujuan]) }}
				</span>
				<button
					type="button"
					class="rounded-md bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
					@click="bukaPersetujuan"
				>
					{{ __("Lihat") }}
				</button>
				<button
					type="button"
					class="rounded p-1 hover:bg-red-100"
					:aria-label="__('Tutup')"
					@click="bannerDitutupPada = persetujuan.total"
				>
					<FeatherIcon name="x" class="h-4 w-4" />
				</button>
			</div>

			<!-- SO Siap Kirim (nextend): barang pesanan sudah disisihkan, sampai banner ditutup -->
			<div
				v-if="!mobileRole && siapKirim.jumlah && siapKirim.jumlah > siapKirimDitutupPada"
				class="flex items-center gap-3 border-b border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800"
				data-test="banner-so-siap-kirim"
			>
				<FeatherIcon name="truck" class="h-4 w-4 flex-shrink-0" />
				<span class="flex-1">
					{{ __("Ada {0} pesanan yang barangnya sudah siap dikirim.", [siapKirim.jumlah]) }}
				</span>
				<button
					type="button"
					class="rounded-md bg-green-600 px-3 py-1 text-xs font-semibold text-white hover:bg-green-700"
					@click="bukaSiapKirim"
				>
					{{ __("Lihat") }}
				</button>
				<button
					type="button"
					class="rounded p-1 hover:bg-green-100"
					:aria-label="__('Tutup')"
					@click="siapKirimDitutupPada = siapKirim.jumlah"
				>
					<FeatherIcon name="x" class="h-4 w-4" />
				</button>
			</div>

			<!-- Cek bayar (nextend): transfer ditolak / nota gagal terbit menunggu tindakan kasir -->
			<div
				v-if="!mobileRole && menungguPerluAksi && !shiftStore.isSpgMode"
				class="flex items-center gap-3 border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800"
				data-test="banner-transaksi-menunggu"
			>
				<FeatherIcon name="alert-circle" class="h-4 w-4 flex-shrink-0" />
				<span class="flex-1">
					{{ __("Ada {0} transaksi yang perlu Anda selesaikan (ditolak atau nota gagal terbit).", [menungguPerluAksi]) }}
				</span>
				<button
					type="button"
					class="rounded-md bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
					@click="bukaMenunggu"
				>
					{{ __("Lihat") }}
				</button>
			</div>

			<!-- Phone layout for SPG / Kepala Toko (components/mobile) -->
			<MobileShell
				v-if="mobileRole"
				:role="mobileRole"
				:active="mobileActiveTab"
				:badges="mobileBadges"
				:title="mobileTitle"
				@navigate="handleMobileNavigate"
			>
				<template #header>
					<button
						v-if="TAB_LAINNYA.includes(mobileTab)"
						type="button"
						class="-ms-2 flex h-11 w-11 items-center justify-center rounded-lg text-[#36414C]"
						:aria-label="__('Kembali')"
						:data-test="`mobile-back-${BACK_TEST[mobileTab]}`"
						@click="mobileBack"
					>
						<FeatherIcon name="chevron-left" class="h-6 w-6" />
					</button>
					<button
						v-else-if="mobileRole === 'kt' && mobileTab === 'jual'"
						type="button"
						class="-ms-2 flex h-11 w-11 items-center justify-center rounded-lg text-[#36414C]"
						:aria-label="__('Kembali')"
						data-test="mobile-back"
						@click="goMobileTab('pesanan')"
					>
						<FeatherIcon name="chevron-left" class="h-6 w-6" />
					</button>
					<h1 class="flex-1 truncate text-base font-semibold">{{ mobileTitle }}</h1>
					<span
						v-if="offlineStore.isOffline"
						class="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
					>
						{{ __("Offline") }}
					</span>
				</template>

				<!-- Jual (SPG) / Buat pesanan (Kepala Toko): same catalog + cart as the desktop -->
				<div v-show="mobileTab === 'jual'" class="flex min-h-0 flex-1 flex-col" data-test="mobile-jual">
					<div
						v-if="!shiftStore.hasOpenShift"
						class="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
					>
						<template v-if="shiftStore.isSpgMode">
							<p class="text-sm text-[#5F6B78]">
								{{ __("Pilih shift kasir yang akan menerima pembayaran pesanan") }}
							</p>
							<button
								type="button"
								class="min-h-[44px] rounded-lg bg-[#B83A23] px-5 text-sm font-semibold text-white"
								@click="showSpgShiftDialog = true"
							>
								{{ __("Pilih Shift Kasir") }}
							</button>
						</template>
						<template v-else>
							<p class="text-sm text-[#5F6B78]">
								{{ __("Please open a shift to start making sales") }}
							</p>
							<button
								type="button"
								class="min-h-[44px] rounded-lg bg-[#B83A23] px-5 text-sm font-semibold text-white"
								@click="uiStore.showOpenShiftDialog = true"
							>
								{{ __("Open Shift") }}
							</button>
						</template>
					</div>
					<template v-else>
						<div
							v-show="uiStore.mobileActiveTab === 'items'"
							class="flex min-h-0 flex-1 flex-col overflow-hidden bg-white"
						>
							<ItemsSelector
								ref="itemsSelectorRef"
								mobile
								:pos-profile="shiftStore.profileName"
								:cart-items="cartStore.invoiceItems"
								:currency="shiftStore.profileCurrency"
								@item-selected="handleItemSelected"
							/>
						</div>
						<div
							v-show="uiStore.mobileActiveTab === 'cart'"
							class="flex min-h-0 flex-1 flex-col overflow-hidden bg-gray-50"
						>
							<button
								type="button"
								class="flex min-h-[44px] flex-shrink-0 items-center gap-1 border-b border-gray-200 bg-white px-3 text-sm font-medium text-[#B83A23]"
								data-test="mobile-back-items"
								@click="uiStore.setMobileTab('items')"
							>
								<FeatherIcon name="chevron-left" class="h-5 w-5" />
								{{ __("Lanjut pilih barang") }}
							</button>
							<InvoiceCart
								mobile
								:items="cartStore.invoiceItems"
								:customer="cartStore.customer"
								:spg-mode="shiftStore.isSpgMode"
								:so-aktif-count="soAktifCount"
								:so-aktif-enabled="soAktifEnabled"
								@show-so-aktif="showAmbilPesananDialog = true"
								:spg-faktur="currentSpgFaktur"
								:spg-faktur-available="spgFakturAvailable"
								@edit-spg-faktur="showSpgFaktur = true"
								:subtotal="cartStore.subtotal"
								:tax-amount="cartStore.totalTax"
								:discount-amount="cartStore.totalDiscount"
								:additional-discount="cartStore.additionalDiscount"
								:grand-total="cartStore.grandTotal"
								:pos-profile="shiftStore.profileName"
								:company="shiftStore.profileCompany"
								:currency="shiftStore.profileCurrency"
								:applied-offers="cartStore.appliedOffers"
								:warehouses="profileWarehouses"
								@update-quantity="cartStore.updateItemQuantity"
								@remove-item="(itemCode, uom) => cartStore.removeItem(itemCode, uom)"
								@select-customer="handleCustomerSelected"
								@create-customer="handleCreateCustomer"
								@edit-customer="handleEditCustomer"
								@proceed-to-payment="handleProceedToPayment"
								@clear-cart="handleClearCart"
								@save-draft="handleSaveDraft"
								@apply-coupon="uiStore.showCouponDialog = true"
								@show-offers="uiStore.showOffersDialog = true"
								@remove-offer="
									(offer) =>
										cartStore.removeOffer(
											offer,
											shiftStore.currentProfile,
											offersDialogRef.value
										)
								"
								@update-uom="cartStore.changeItemUOM"
								@edit-tinting="openTintingDialog"
								@edit-addons="openAddonDialog"
								@view-shift="uiStore.showOpenShiftDialog = true"
								@show-drafts="uiStore.showDraftDialog = true"
								@show-spg-orders="goMobileTab('pesanan')"
								:nota-ditolak="notaRiwayat.ditolak"
								:nota-menunggu="notaRiwayat.menunggu"
								@show-history="openHistoryDialog"
								@close-shift="handleCloseShift()"
								@show-shift-history="navigateToShiftHistory"
							/>
						</div>
					</template>
				</div>

				<template v-if="shiftStore.isSpgMode">
					<SpgOmsetPage
						v-if="mobileRole === 'spg' && mobileTab === 'omset'"
						:currency="shiftStore.profileCurrency"
					/>
					<KtPesananTab
						v-if="mobileRole === 'kt' && mobileTab === 'pesanan'"
						v-model="ktSegment"
						:pesanan-count="spgOrdersCount"
						:so-count="draftSoCount"
						@buat="buatPesanan"
					>
						<div v-if="ktSegment === 'so'" class="p-4">
							<DraftSoDaftar
								mobile
								:pos-profile="shiftStore.profileName"
								:currency="shiftStore.profileCurrency"
								:offline="offlineStore.isOffline"
								@count="draftSoCount = $event"
							/>
						</div>
					</KtPesananTab>
					<SpgOrdersPage
						v-if="mobileTab === 'pesanan' && !(mobileRole === 'kt' && ktSegment === 'so')"
						ref="spgOrdersPageRef"
						:pos-profile="shiftStore.profileName"
						:currency="shiftStore.profileCurrency"
						:offline="offlineStore.isOffline"
						:highlight="lastSavedSpgOrder"
						:editing="editingSpgOrder"
						@orders-changed="setSpgOrders"
						@edit-order="handleMobileEditOrder"
					/>
				</template>
				<template v-if="mobileRole === 'kt'">
					<KtHomePage
						v-if="mobileTab === 'beranda'"
						:persetujuan="persetujuan"
						:offline="offlineStore.isOffline"
						@open-kaskecil="goMobileTab('kaskecil')"
						@open-setujui="bukaSetujuiJenis"
						@open-pesanan-cek="kirimSiap"
						:kasus="kasusJumlah"
						@open-tinting="goMobileTab('tinting')"
						@open-kasus="bukaKasus()"
						:shift-lama="shiftStore.shiftLama"
						@tutup-shift-lama="tutupShiftLama"
						@buat-pesanan="buatPesanan"
					/>
					<KasKecilPage
						v-else-if="mobileTab === 'kaskecil'"
						:offline="offlineStore.isOffline"
					/>
					<PersetujuanDialog
						v-else-if="mobileTab === 'setujui'"
						as-page
						:model-value="true"
						:initial="persetujuan"
						:initial-jenis="setujuiJenis"
						@changed="(data) => (persetujuan = data)"
					/>
				</template>
				<JobTintingPage
					v-if="mobileTab === 'tinting' && mobileRole === 'kt'"
					:offline="offlineStore.isOffline"
				/>
				<KasusAuditPage
					v-else-if="mobileTab === 'kasus'"
					ref="kasusPageRef"
					:offline="offlineStore.isOffline"
					:cabang="shiftStore.isKepalaToko"
					:awal="kasusAwal"
					@changed="loadKasusJumlah"
				/>
				<TintaPage
					v-else-if="mobileTab === 'tinta'"
					ref="tintaPageRef"
					:warehouses="tintaUsage.warehouses"
					:default-warehouse="shiftStore.currentProfile?.warehouse || ''"
					@title="(value) => (tintaTitle = value)"
				/>
				<StokGudangPage
					v-else-if="mobileTab === 'stok-gudang'"
					ref="stokPageRef"
					@title="(value) => (stokTitle = value)"
				/>
				<ReturPage
					v-else-if="mobileTab === 'retur' && shiftStore.isKepalaToko"
					ref="returPageRef"
					:offline="offlineStore.isOffline"
					:bisa-retur-supplier="bisaReturSupplier"
					@title="(value) => (returTitle = value)"
					@retur-supplier="handleReturSupplier"
					@selesai="goMobileTab('lainnya')"
				/>
				<BranchDeliveryStatus
					v-else-if="mobileTab === 'status-kiriman'"
					:pos-profile="shiftStore.profileName"
				/>
				<BranchTaxStatus
					v-else-if="mobileTab === 'status-pajak' && taxStatusAllowed"
					:pos-profile="shiftStore.profileName"
				/>
				<MobileMenuList
					v-else-if="mobileTab === 'lainnya'"
					:groups="mobileMenuGroups"
					@select="handleMobileMenu"
				/>

				<MobileInstallSheet ref="installSheetRef" />

				<template #above-nav>
					<button
						v-if="
							mobileTab === 'jual' &&
							shiftStore.hasOpenShift &&
							uiStore.mobileActiveTab === 'items' &&
							cartStore.itemCount > 0
						"
						type="button"
						class="flex min-h-[52px] flex-shrink-0 items-center justify-between gap-3 bg-[#B83A23] px-4 text-white"
						data-test="mobile-cart-bar"
						@click="uiStore.setMobileTab('cart')"
					>
						<span class="text-sm" data-bump>
							{{ __("{0} barang", [cartStore.itemCount]) }} ·
							<strong>{{
								cartBarAmount(cartStore.grandTotal, shiftStore.profileCurrency)
							}}</strong>
						</span>
						<span class="text-sm font-semibold">{{ __("Lihat keranjang") }}</span>
					</button>
				</template>
			</MobileShell>

			<!-- Main Content: Responsive Layout -->
			<div
				v-else-if="shiftStore.hasOpenShift"
				class="flex-1 min-h-0 flex overflow-hidden relative"
			>
				<!-- Icon-Only Management Slider - Always Visible -->
				<ManagementSlider
					:show-approval="persetujuan.penyetuju"
					:approval-count="persetujuan.total"
					:show-tinta-usage="tintaUsage.allowed"
					:show-kas-kecil="kasKecil.allowed && !offlineStore.isOffline"
					@menu-clicked="handleManagementMenuClick"
				/>

				<!-- Main Content Container -->
				<div
					ref="containerRef"
					class="flex-1 flex flex-col lg:flex-row overflow-hidden relative"
				>
					<!-- Mobile Tab Navigation -->
					<div
						class="lg:hidden bg-white border-b border-gray-200 flex shadow-sm sticky top-0 z-[100]"
					>
						<button
							@click="handleTabSwitch('items')"
							:class="[
								'flex-1 px-3 py-3 text-sm font-semibold transition-[color,background-color,border-color] duration-100 relative touch-manipulation',
								uiStore.mobileActiveTab === 'items'
									? 'text-blue-600 border-b-3 border-blue-600 bg-blue-50'
									: 'text-gray-600 hover:text-gray-800 hover:bg-gray-50 active:bg-gray-100',
							]"
							:aria-label="__('View items')"
							:aria-selected="uiStore.mobileActiveTab === 'items'"
							role="tab"
						>
							<div class="flex items-center justify-center gap-1.5">
								<svg
									class="w-5 h-5"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
									/>
								</svg>
								<span>{{ __("Items") }}</span>
							</div>
						</button>
						<button
							@click="handleTabSwitch('cart')"
							:class="[
								'flex-1 px-3 py-3 text-sm font-semibold transition-[color,background-color,border-color] duration-100 relative touch-manipulation',
								uiStore.mobileActiveTab === 'cart'
									? 'text-blue-600 border-b-3 border-blue-600 bg-blue-50'
									: 'text-gray-600 hover:text-gray-800 hover:bg-gray-50 active:bg-gray-100',
							]"
							:aria-label="__('View cart')"
							:aria-selected="uiStore.mobileActiveTab === 'cart'"
							role="tab"
						>
							<div class="flex items-center justify-center gap-1.5">
								<svg
									class="w-5 h-5"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
									/>
								</svg>
								<span>{{ __("Cart") }}</span>
								<span
									v-if="cartStore.itemCount > 0"
									class="bg-blue-600 text-white text-[10px] font-bold rounded-full min-w-[20px] h-5 px-1.5 flex items-center justify-center shadow-sm"
								>
									{{ cartStore.itemCount }}
								</span>
							</div>
						</button>
					</div>

					<!-- Operasional opens independently of the sale/cart tabs. -->
					<button
						v-if="operationsContext"
						type="button"
						class="lg:hidden flex-shrink-0 min-h-11 px-3 py-2 text-sm font-semibold text-blue-700 bg-blue-50 border-b border-blue-100"
						data-test="mobile-operasional"
						@click="showOperations = true"
					>{{ __("Operasional · Permintaan / Cek barang") }}</button>

					<!-- Left: Items Selector (Desktop) / Tab Content (Mobile) -->
					<keep-alive>
						<div
							v-if="uiStore.isDesktop || uiStore.mobileActiveTab === 'items'"
							:style="{
								width: uiStore.isDesktop ? uiStore.leftPanelWidth + 'px' : '100%',
							}"
							:class="[
								'flex flex-col bg-white overflow-hidden',
								uiStore.isDesktop ? 'flex-shrink-0' : 'flex-1',
							]"
							style="contain: layout style paint"
						>
							<ItemsSelector
								ref="itemsSelectorRef"
								:pos-profile="shiftStore.profileName"
								:cart-items="cartStore.invoiceItems"
								:currency="shiftStore.profileCurrency"
								@item-selected="handleItemSelected"
								:show-order-camera="canAccessShiftActions"
								:show-queue="canAccessShiftActions"
								:queue-count="spgQueueCount"
								@pos-order-scanned="handlePosOrderScanned"
								@open-order-camera="showOrderCameraDialog = true"
								@show-spg-queue="openSpgQueueDialog"
							/>
						</div>
					</keep-alive>

					<!-- Draggable Divider (Desktop Only) -->
					<div
						v-if="uiStore.isDesktop"
						ref="dividerRef"
						role="separator"
						aria-orientation="vertical"
						@pointerdown="startResize"
						class="w-1 bg-gray-200 hover:bg-blue-400 cursor-col-resize relative flex-shrink-0 transition-[background-color] duration-100 hidden lg:block"
						:class="{
							'bg-blue-500': uiStore.isResizing,
							'pointer-events-none opacity-0': uiStore.isAnyDialogOpen,
							'z-[1]': !uiStore.isAnyDialogOpen,
						}"
					>
						<div
							class="absolute inset-y-0 -left-2 -right-2"
							style="cursor: col-resize"
						></div>
						<div
							class="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-1 h-12 bg-gray-400 rounded-full"
							:class="{
								'bg-blue-600': uiStore.isResizing,
								'bg-blue-500': !uiStore.isResizing,
							}"
							style="transition: background-color 0.1s ease; opacity: 0.8"
						></div>
					</div>

					<!-- Right: Invoice Cart (Desktop) / Tab Content (Mobile) -->
					<keep-alive>
						<div
							v-if="uiStore.isDesktop || uiStore.mobileActiveTab === 'cart'"
							:class="[
								'flex flex-col bg-gray-50 overflow-hidden',
								uiStore.isDesktop ? 'flex-1' : 'flex-1',
							]"
							style="min-width: 300px; contain: layout style paint"
						>
							<InvoiceCart
								:items="cartStore.invoiceItems"
								:customer="cartStore.customer"
								:spg-mode="shiftStore.isSpgMode"
								:spg-orders-count="spgOrdersCount"
								:so-aktif-count="soAktifCount"
								:so-aktif-enabled="soAktifEnabled"
								@show-so-aktif="showAmbilPesananDialog = true"
								:spg-faktur="currentSpgFaktur"
								:spg-faktur-available="spgFakturAvailable"
								@edit-spg-faktur="showSpgFaktur = true"
								:spg-choices="directSpgChoices"
								:subtotal="cartStore.subtotal"
								:tax-amount="cartStore.totalTax"
								:discount-amount="cartStore.totalDiscount"
								:additional-discount="cartStore.additionalDiscount"
								:grand-total="cartStore.grandTotal"
								:pos-profile="shiftStore.profileName"
								:company="shiftStore.profileCompany"
								:currency="shiftStore.profileCurrency"
								:applied-offers="cartStore.appliedOffers"
								:warehouses="profileWarehouses"
								@update-quantity="cartStore.updateItemQuantity"
								@remove-item="
									(itemCode, uom) => cartStore.removeItem(itemCode, uom)
								"
								@select-customer="handleCustomerSelected"
								@create-customer="handleCreateCustomer"
								@edit-customer="handleEditCustomer"
								@proceed-to-payment="handleProceedToPayment"
								@clear-cart="handleClearCart"
								@save-draft="handleSaveDraft"
								@apply-coupon="uiStore.showCouponDialog = true"
								@show-offers="uiStore.showOffersDialog = true"
								@remove-offer="
									(offer) =>
										cartStore.removeOffer(
											offer,
											shiftStore.currentProfile,
											offersDialogRef.value
										)
								"
								@update-uom="cartStore.changeItemUOM"
								@edit-tinting="openTintingDialog"
								@edit-addons="openAddonDialog"
								@view-shift="uiStore.showOpenShiftDialog = true"
								@show-drafts="uiStore.showDraftDialog = true"
								@show-spg-orders="openPesananSaya"
								:nota-ditolak="notaRiwayat.ditolak"
								:nota-menunggu="notaRiwayat.menunggu"
								@show-history="openHistoryDialog"
								@close-shift="handleCloseShift()"
								@show-shift-history="navigateToShiftHistory"
							/>
						</div>
					</keep-alive>

					<!-- Mobile Floating Cart Button -->
					<button
						v-if="
							!uiStore.isDesktop &&
							uiStore.mobileActiveTab === 'items' &&
							cartStore.itemCount > 0
						"
						@click="uiStore.setMobileTab('cart')"
						class="lg:hidden fixed bottom-20 end-4 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-full p-4 shadow-2xl hover:shadow-3xl hover:from-blue-700 hover:to-blue-800 active:from-blue-800 active:to-blue-900 transition-[background,box-shadow,transform] duration-200 z-50 touch-manipulation active:scale-95 ring-4 ring-blue-100"
						:aria-label="__('View cart with {0} items', [cartStore.itemCount])"
					>
						<div class="relative">
							<svg
								class="w-7 h-7"
								fill="none"
								stroke="currentColor"
								viewBox="0 0 24 24"
								stroke-width="2.5"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
								/>
							</svg>
							<span
								class="absolute -top-2 -end-2 bg-red-500 text-white text-xs font-bold rounded-full min-w-[22px] h-[22px] px-1 flex items-center justify-center shadow-lg animate-pulse"
							>
								{{ cartStore.itemCount }}
							</span>
						</div>
					</button>

					<!-- PWA Install Badge (Mobile Only) -->
					<InstallAppBadge />
				</div>
			</div>

			<!-- No Shift Placeholder -->
			<div
				v-else
				class="flex-1 min-h-0 flex items-center justify-center bg-gray-50"
			>
				<div class="text-center">
					<div
						class="mx-auto flex items-center justify-center h-24 w-24 rounded-full bg-blue-100"
					>
						<svg
							class="h-12 w-12 text-blue-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
					</div>
					<h3 class="mt-4 text-lg font-medium text-gray-900">
						{{ __("Welcome to POS Next") }}
					</h3>
					<template v-if="shiftStore.isSpgMode">
						<p class="mt-2 text-sm text-gray-500">
							{{ __("Pilih shift kasir yang akan menerima pembayaran pesanan") }}
						</p>
						<Button
							variant="solid"
							theme="blue"
							@click="showSpgShiftDialog = true"
							class="mt-6"
						>
							{{ __("Pilih Shift Kasir") }}
						</Button>
					</template>
					<template v-else>
						<p class="mt-2 text-sm text-gray-500">
							{{ __("Please open a shift to start making sales") }}
						</p>
						<Button
							variant="solid"
							theme="blue"
							@click="uiStore.showOpenShiftDialog = true"
							class="mt-6"
						>
							{{ __("Open Shift") }}
						</Button>
					</template>
				</div>
			</div>

			<!-- Payment Dialog -->
			<PaymentDialog
				ref="paymentDialogRef"
				v-model="uiStore.showPaymentDialog"
				:grand-total="cartStore.grandTotal"
				:subtotal="cartStore.subtotal"
				:pos-profile="shiftStore.profileName"
				:currency="shiftStore.profileCurrency"
				:is-offline="offlineStore.isOffline"
				:allow-partial-payment="posSettingsStore.allowPartialPayment"
				:allow-credit-sale="posSettingsStore.allowCreditSale"
				allow-delivery
				:allow-customer-credit-payment="posSettingsStore.allowCustomerCreditPayment"
				:allow-write-off="posSettingsStore.allowWriteOffChange"
				:write-off-limit="shiftStore.writeOffLimit"
				:customer="cartStore.customer"
				:company="shiftStore.profileCompany"
				:additional-discount="cartStore.additionalDiscount"
				:items="cartStore.invoiceItems"
				:tax-amount="cartStore.totalTax"
				:discount-amount="cartStore.totalDiscount"
				:target-doctype="cartStore.targetDoctype"
				:is-submitting="cartStore.isSubmitting"
				:applied-offer-count="cartStore.appliedOffers.length"
				:locked-sales-person="cartStore.posOrderSalesPerson"
				:direct-sales-person="cartStore.directSalesPerson"
				:order-delivery="cartStore.posOrderDelivery"
				:order-faktur="currentSpgFaktur"
				@payment-completed="handlePaymentCompleted"
				@update-additional-discount="handleAdditionalDiscountUpdate"
				@show-offers="uiStore.showOffersDialog = true"
				@show-coupon="uiStore.showCouponDialog = true"
			/>

			<SpgFakturSheet
				v-if="spgFakturAvailable"
				v-model="showSpgFaktur"
				:customer="selectedCustomerId"
				:customer-label="cartStore.customer?.customer_name || selectedCustomerId"
				:shift="shiftStore.currentShift?.name"
				:request="currentSpgFaktur"
				@save="cartStore.spgFaktur = $event"
			/>

			<!-- Customer Selection Dialog -->
			<CustomerDialog
				v-model="uiStore.showCustomerDialog"
				:pos-profile="shiftStore.profileName"
				@customer-selected="handleCustomerSelected"
			/>

			<!-- SPG: pick the cashier shift orders are paid at (nextend POS Order) -->
			<SpgShiftDialog
				v-model="showSpgShiftDialog"
				:current-shift-name="shiftStore.currentShift?.name"
				@shift-selected="handleShiftOpened"
			/>
			<!-- SPG: Dikirim or taken along, asked before the order is saved -->
			<SpgSaveOrderDialog
				v-model="showSpgSaveDialog"
				:mobile="Boolean(mobileRole)"
				:customer="spgOrderCustomer"
				:customer-name="cartStore.customer?.customer_name || spgOrderCustomer"
				:initial="cartStore.posOrderDelivery"
				:items="cartStore.invoiceItems"
				:short-items="cartStore.shortItems"
				:kt="shiftStore.isKepalaToko && cartStore.targetDoctype === 'Sales Order'"
				:route="shiftStore.isKepalaToko ? cartStore.ktRoute : ''"
				:notes="cartStore.ktNotes"
				:offline="offlineStore.isOffline"
				:split="cartStore.saleSplit"
				:subtotal="cartStore.subtotal"
				:discount="Number(cartStore.additionalDiscount) || 0"
				:grand-total="cartStore.grandTotal"
				:offer-count="cartStore.appliedOffers.length"
				:coupon-code="cartStore.appliedCoupon?.code || cartStore.appliedCoupon?.name || ''"
				:currency="shiftStore.profileCurrency"
				:suspended="
					uiStore.showCustomerDialog ||
					uiStore.showCreateCustomerDialog ||
					uiStore.showOffersDialog ||
					uiStore.showCouponDialog
				"
				:saving="savingSpgOrder"
				@pick-customer="uiStore.showCustomerDialog = true"
				@show-offers="uiStore.showOffersDialog = true"
				@show-coupon="uiStore.showCouponDialog = true"
				@release-discounts="releaseSpgDiscounts"
				@save="handleSaveSpgOrder"
			/>
			<Dialog
				v-model="showDraftSoDialog"
				:options="{ title: __('Sales Order'), size: 'lg' }"
			>
				<template #body-content>
					<DraftSoDaftar
						v-if="showDraftSoDialog"
						:pos-profile="shiftStore.profileName"
						:currency="shiftStore.profileCurrency"
						:offline="offlineStore.isOffline"
						@count="draftSoCount = $event"
					/>
				</template>
			</Dialog>
			<SpgOrdersDialog
				:pos-profile="shiftStore.profileName"
				ref="spgOrdersDialogRef"
				v-model="showSpgOrdersDialog"
				:currency="shiftStore.profileCurrency"
				@orders-changed="setSpgOrders"
				@edit-order="handleEditSpgOrder"
			/>
			<PersetujuanDialog
				v-model="showPersetujuanDialog"
				:initial="persetujuan"
				@changed="(data) => (persetujuan = data)"
			/>
			<Dialog
				v-model="showKasusDialog"
				:options="{ title: __('Pertanyaan auditor'), size: 'lg' }"
			>
				<template #body-content>
					<div class="flex max-h-[65vh] flex-col overflow-y-auto">
						<KasusAuditPage
							v-if="showKasusDialog"
							:offline="offlineStore.isOffline"
							:cabang="shiftStore.isKepalaToko"
							:awal="kasusAwal"
							@changed="loadKasusJumlah"
						/>
					</div>
				</template>
			</Dialog>
			<PemakaianTintaDialog
				v-model="showPemakaianTintaDialog"
				:warehouses="tintaUsage.warehouses"
				:default-warehouse="shiftStore.currentProfile?.warehouse || ''"
				:initial-tab="tintaInitialTab"
			/>
			<OperasionalToko
				v-if="operationsContext && operationsOpened"
				v-model="showOperations"
				:context="operationsContext"
				:initial-tab="operationsInitialTab"
				:offline="offlineStore.isOffline"
				:locked="isSessionLocked"
				:default-warehouse="shiftStore.profileWarehouse || ''"
			/>
			<KasKecilDialog v-model="showKasKecilDialog" :offline="offlineStore.isOffline" />
			<SoSiapKirimDialog
				v-model="showSiapKirimDialog"
				:data="siapKirim"
				:loading="siapKirimLoading"
				:offline="offlineStore.isOffline"
				:spg-mode="shiftStore.isSpgMode"
				@reload="loadSiapKirim"
				@kirim="kirimSiap"
			/>
			<AmbilPesananDialog
				v-model="showAmbilPesananDialog"
				:initial-kode="ambilKode"
				:tanpa-bayar="shiftStore.isSpgMode"
				:drafts="!shiftStore.isSpgMode || shiftStore.isKepalaToko"
				:offline="offlineStore.isOffline"
				:pos-profile="cartStore.posProfile"
				:currency="shiftStore.profileCurrency"
				@menunggu="handleMenungguBaru"
				@approval="handlePengirimanDitahan"
				@print-invoice="(name) => handlePrintInvoice({ name })"
				:printing="printingInvoices"
				@print-order="(names, mode) => printInvoices(names, { doctype: 'Sales Order', mode })"
				@order-paid="cetakPesananOtomatis"
			/>
			<TerimaTransferDialog
				v-model="showTerimaTransferDialog"
				:pos-profile="cartStore.posProfile"
				:currency="shiftStore.profileCurrency"
				:initial-customer="cartStore.customer"
				@print-invoice="(name) => handlePrintInvoice({ name })"
				@menunggu="handleMenungguBaru"
			/>
			<ChangePasswordDialog v-model="showChangePasswordDialog" :offline="offlineStore.isOffline" />
			<TransferShiftDialog
				v-model="showTransferShiftDialog"
				:pos-profile="cartStore.posProfile"
				:currency="shiftStore.profileCurrency"
			/>
			<PanduanDialog
				v-model="showPanduanDialog"
				:categories="panduanCategories"
				:loading="panduanLoading"
				:load-error="panduanError"
			/>
			<SpgInvoicesDialog
				v-model="showSpgInvoicesDialog"
				:currency="shiftStore.profileCurrency"
				:refresh-token="riwayatRefreshToken"
				@view-invoice="handleViewInvoice"
			/>
			<SpgQueueDialog
				ref="spgQueueDialogRef"
				v-model="showSpgQueueDialog"
				:shift-name="shiftStore.currentShift?.name"
				:offline="offlineStore.isOffline"
				:currency="shiftStore.profileCurrency"
				@load-order="handleLoadQueueOrder"
				@queue-changed="(count) => (spgQueueCount = count)"
				@open-camera="openOrderCameraFromQueue"
			/>
			<OrderQrCameraDialog
				v-model="showOrderCameraDialog"
				@scanned="handlePosOrderScanned"
			/>

			<!-- Shift Opening Dialog -->
			<ShiftOpeningDialog
				v-model="uiStore.showOpenShiftDialog"
				@shift-opened="handleShiftOpened"
			/>

			<!-- Shift Closing Dialog -->
			<ShiftClosingDialog
				v-model="uiStore.showCloseShiftDialog"
				:opening-shift="menutupShiftLama?.name || shiftStore.currentShift?.name"
				@shift-closed="handleShiftClosed"
				@open-menunggu="uiStore.showCloseShiftDialog = false; bukaMenunggu()"
			/>

			<!-- Draft Invoices Dialog -->
			<DraftInvoicesDialog
				v-model="uiStore.showDraftDialog"
				:currency="shiftStore.profileCurrency"
				:allow-print-draft-invoices="posSettingsStore.allowPrintDraftInvoices"
				@load-draft="handleLoadDraft"
				@drafts-updated="draftsStore.updateDraftsCount"
			/>

			<ReturDialog
				v-if="showReturDialog"
				v-model="showReturDialog"
				:offline="offlineStore.isOffline"
				:bisa-retur-supplier="bisaReturSupplier"
				@retur-supplier="handleReturSupplier"
			/>

			<!-- Sales Approval Dialog (nextend) -->
			<ApprovalPendingDialog
				v-model="showApprovalDialog"
				:info="approvalInfo"
				:bisa-daftar="!shiftStore.isSpgMode"
				@open-list="showApprovalDialog = false; loadMenunggu(); bukaMenunggu()"
				@status-checked="handleApprovalStatus"
				@cancelled="handleApprovalCancelled"
			/>

			<!-- Cek bayar treasury (nextend) -->
			<CekBayarDialog
				v-model="showCekDialog"
				:info="cekInfo"
				:start-ganti="cekStartGanti"
				:pos-profile="cartStore.posProfile"
				:currency="shiftStore.profileCurrency"
				:offline="offlineStore.isOffline"
				:perlu-cek="perluCekModes"
				@changed="handleCekChanged"
				@cancelled="loadMenunggu"
				:printing="printingInvoices"
				@print="(names, doctype, mode) => printInvoices(names, { doctype, mode })"
				@open-list="showCekDialog = false; bukaMenunggu()"
			/>
			<TransaksiMenungguDialog
				v-model="showMenungguDialog"
				:pos-profile="menutupShiftLama?.pos_profile || cartStore.posProfile"
				:currency="shiftStore.profileCurrency"
				:offline="offlineStore.isOffline"
				:reload-key="menungguReloadKey"
				@changed="terapkanMenunggu"
				@open="bukaCek"
				@terbit="handleCekChanged"
			/>

			<!-- Coupon Dialog -->
			<CouponDialog
				v-model="uiStore.showCouponDialog"
				:subtotal="cartStore.subtotal"
				:tax-amount="cartStore.totalTax"
				:grand-total="cartStore.grandTotal"
				:items="cartStore.invoiceItems"
				:pos-profile="shiftStore.profileName"
				:customer="cartStore.customer?.name || cartStore.customer"
				:company="shiftStore.profileCompany"
				:currency="shiftStore.profileCurrency"
				:applied-coupon="cartStore.appliedCoupon"
				@discount-applied="handleDiscountApplied"
				@discount-removed="handleDiscountRemoved"
			/>

			<!-- Offers Dialog -->
			<OffersDialog
				ref="offersDialogRef"
				v-model="uiStore.showOffersDialog"
				:subtotal="cartStore.subtotal"
				:items="cartStore.invoiceItems"
				:pos-profile="shiftStore.profileName"
				:customer="cartStore.customer?.name || cartStore.customer"
				:company="shiftStore.profileCompany"
				:currency="shiftStore.profileCurrency"
				:applied-offers="cartStore.appliedOffers"
				@apply-offer="handleApplyOffer"
				@remove-offer="
					(offer) =>
						cartStore.removeOffer(
							offer,
							shiftStore.currentProfile,
							offersDialogRef.value
						)
				"
			/>

			<!-- Batch/Serial Dialog -->
			<BatchSerialDialog
				v-model="uiStore.showBatchSerialDialog"
				:item="cartStore.pendingItem"
				:quantity="cartStore.pendingItemQty"
				:warehouse="shiftStore.profileWarehouse"
				:pos-profile="cartStore.posProfile"
				@batch-serial-selected="handleBatchSerialSelected"
			/>

			<!-- Generic Item Selection Dialog -->
			<ItemAddonDialog
				v-model="showAddonDialog"
				:item="addonDialogItem"
				:currency="shiftStore.profileCurrency"
				@save="handleAddonsSaved"
			/>

			<TintChoiceDialog
				:pending="cartStore.pendingTintChoice"
				@answer="handleTintChoice"
			/>

			<TintingDialog
				v-model="showTintingDialog"
				:item="tintingDialogItem"
				:lines="cartStore.invoiceItems"
				:currency="shiftStore.profileCurrency"
				@save="handleTintingSaved"
			/>

			<ItemSelectionDialog
				v-model="uiStore.showItemSelectionDialog"
				:item="cartStore.pendingItem"
				:mode="cartStore.selectionMode"
				:pos-profile="shiftStore.profileName"
				:currency="shiftStore.profileCurrency"
				@option-selected="handleOptionSelected"
			/>

			<!-- Invoice History Dialog -->
			<InvoiceHistoryDialog
				v-model="uiStore.showHistoryDialog"
				:hanya-lihat="shiftStore.isKepalaToko"
				:pos-profile="shiftStore.profileName"
				:pos-opening-shift="shiftStore.currentShift?.name"
				:currency="shiftStore.profileCurrency"
				@view-invoice="handleViewInvoice"
				@print-invoice="handlePrintInvoice"
			/>

			<!-- Shift History Dialog -->
			<ShiftHistoryDialog
				v-model="showShiftHistoryDialog"
				:pos-profile="shiftStore.profileName"
				:currency="shiftStore.profileCurrency"
			/>

			<!-- Offline Invoices Dialog -->
			<OfflineInvoicesDialog
				v-model="uiStore.showOfflineInvoicesDialog"
				:is-offline="offlineStore.isOffline"
				:pending-invoices="offlineStore.pendingInvoicesList"
				:is-syncing="offlineStore.isSyncing"
				:currency="shiftStore.profileCurrency"
				@sync-all="handleSyncAll"
				@delete-invoice="handleDeleteOfflineInvoice"
				@edit-invoice="handleEditOfflineInvoice"
				@print-invoice="handlePrintInvoice"
				@refresh="offlineStore.loadPendingInvoices"
			/>

			<!-- Create/Edit Customer Dialog -->
			<CreateCustomerDialog
				v-model="uiStore.showCreateCustomerDialog"
				:pos-profile="shiftStore.profileName"
				:initial-name="uiStore.initialCustomerName"
				:customer="editCustomer"
				@customer-created="handleCustomerCreated"
				@customer-updated="handleCustomerUpdated"
			/>

			<!-- Promotion Management -->
			<PromotionManagement
				v-model="showPromotionManagement"
				:pos-profile="shiftStore.profileName"
				:company="shiftStore.profileCompany"
				:currency="shiftStore.profileCurrency"
				@promotion-saved="handlePromotionSaved"
			/>

			<!-- POS Settings -->
			<POSSettings
				v-model="showPOSSettings"
				:pos-profile="shiftStore.profileName"
				:current-warehouse="shiftStore.profileWarehouse"
			/>

			<!-- Stock Lookup Dialog (Products Menu) -->
			<WarehouseAvailabilityDialog
				v-model="showStockLookup"
				mode="search"
				:pos-profile="shiftStore.profileName"
				:company="shiftStore.profileCompany"
			/>

			<!-- Invoice Management -->
			<InvoiceManagement
				v-model="showInvoiceManagement"
				:order-only="shiftStore.isSpgMode"
				:pos-profile="shiftStore.profileName"
				:pos-opening-shift="shiftStore.currentShift?.name"
				:offline="offlineStore.isOffline"
				:refresh-token="riwayatRefreshToken"
				:menunggu-key="menungguKey"
				@print-rows="(names) => printInvoices(names)"
				@buka-cek="bukaCek"
				@cek-changed="handleCekChanged"
				:currency="shiftStore.profileCurrency"
				:history-invoices="invoiceHistoryData"
				:draft-invoices="draftsStore.drafts"
				@view-invoice="handleViewInvoice"
				@print-invoice="handlePrintInvoice"
				@load-draft="handleLoadDraftFromManagement"
				@delete-draft="handleDeleteDraft"
				@refresh-history="loadInvoiceHistoryData"
			/>

			<!-- Invoice Detail Dialog -->
			<InvoiceDetailDialog
				v-model="showInvoiceDetail"
				:invoice-name="selectedInvoiceForView"
				:pos-profile="shiftStore.profileName"
				:currency="shiftStore.profileCurrency"
				:allow-print="!shiftStore.isSpgMode"
				@print-invoice="handlePrintInvoice"
			/>

			<!-- Clear Cart Confirmation Dialog -->
			<Dialog
				v-model="uiStore.showClearCartDialog"
				:options="{ title: __('Clear Cart?'), size: 'xs' }"
			>
				<template #body-content>
					<div class="py-3">
						<p class="text-sm text-gray-600">
							{{ __("Remove all {0} items from cart?", [cartStore.itemCount]) }}
						</p>
					</div>
				</template>
				<template #actions>
					<div class="flex gap-2 w-full">
						<Button
							class="flex-1"
							variant="subtle"
							@click="uiStore.showClearCartDialog = false"
						>
							{{ __("Cancel") }}
						</Button>
						<Button
							class="flex-1"
							variant="solid"
							theme="red"
							@click="confirmClearCart"
						>
							{{ __("Clear All") }}
						</Button>
					</div>
				</template>
			</Dialog>

			<!-- Logout Confirmation Dialog -->
			<Dialog
				v-model="uiStore.showLogoutDialog"
				:options="{ title: __('Sign Out Confirmation'), size: 'md' }"
				:dismissable="!session.logout.loading"
			>
				<template #body-content>
					<!-- WITH SHIFT OPEN -->
					<div v-if="shiftStore.hasOpenShift" class="px-4 py-5">
						<div class="text-center mb-6">
							<div
								class="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-gradient-to-br from-red-100 to-red-200 shadow-md mb-4"
							>
								<svg
									class="h-8 w-8 text-red-600"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
									/>
								</svg>
							</div>
							<h3 class="text-lg font-bold text-red-600 mb-2">
								{{ __("Your Shift is Still Open!") }}
							</h3>
							<p class="text-sm text-gray-600 max-w-sm mx-auto">
								{{
									__("Close your shift first to save all transactions properly")
								}}
							</p>
						</div>

						<!-- Action Buttons -->
						<div class="space-y-3 max-w-md mx-auto">
							<!-- Recommended Action - BLUE -->
							<button
								v-if="!shiftStore.isSpgMode"
								@click="logoutWithCloseShift"
								:disabled="session.logout.loading"
								class="w-full flex items-center justify-center px-5 py-4 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-semibold rounded-lg shadow-lg hover:shadow-blue-500/30 transition-[background,box-shadow,opacity,transform] duration-200 disabled:opacity-50 disabled:cursor-not-allowed transform hover:scale-[1.02] active:scale-[0.98]"
							>
								<svg
									class="w-5 h-5 me-2"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"
									/>
								</svg>
								{{ __("Close Shift & Sign Out") }}
							</button>

							<!-- Alternative Actions -->
							<div class="grid grid-cols-2 gap-2">
								<button
									@click="confirmLogout"
									:disabled="session.logout.loading"
									class="px-4 py-3 bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 text-white font-semibold text-sm rounded-lg shadow-md hover:shadow-red-500/30 transition-[background,box-shadow,opacity] duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
								>
									{{ __("Skip & Sign Out") }}
								</button>
								<button
									@click="uiStore.showLogoutDialog = false"
									:disabled="session.logout.loading"
									class="px-4 py-3 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-sm rounded-lg transition-[background-color,border-color,opacity] duration-200 disabled:opacity-50 disabled:cursor-not-allowed border border-gray-300 hover:border-gray-400"
								>
									{{ __("Cancel") }}
								</button>
							</div>
						</div>
					</div>

					<!-- WITHOUT SHIFT (Simple confirmation) -->
					<div v-else class="px-4 py-5">
						<div class="text-center mb-6">
							<div
								class="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-gradient-to-br from-red-100 to-red-200 shadow-md mb-4"
							>
								<svg
									class="h-8 w-8 text-red-600"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
									/>
								</svg>
							</div>
							<h3 class="text-lg font-bold text-red-600 mb-2">
								{{ __("Sign Out?") }}
							</h3>
							<p class="text-sm text-gray-600">
								{{ __("You will be logged out of POS Next") }}
							</p>
						</div>

						<div class="grid grid-cols-2 gap-3 max-w-sm mx-auto">
							<button
								@click="uiStore.showLogoutDialog = false"
								:disabled="session.logout.loading"
								class="px-5 py-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-md hover:shadow-blue-500/30 transition-[background-color,box-shadow,opacity,transform] duration-200 disabled:opacity-50 transform hover:scale-[1.02] active:scale-[0.98]"
							>
								{{ __("Cancel") }}
							</button>
							<button
								@click="confirmLogout"
								:disabled="session.logout.loading"
								class="px-5 py-4 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-semibold rounded-lg shadow-lg hover:shadow-red-500/30 transition-[background,box-shadow,opacity,transform] duration-200 disabled:opacity-50 disabled:cursor-not-allowed transform hover:scale-[1.02] active:scale-[0.98]"
							>
								<span v-if="!session.logout.loading">{{ __("Sign Out") }}</span>
								<span v-else class="flex items-center justify-center">
									<svg
										class="animate-spin h-5 w-5 me-2"
										fill="none"
										viewBox="0 0 24 24"
									>
										<circle
											class="opacity-25"
											cx="12"
											cy="12"
											r="10"
											stroke="currentColor"
											stroke-width="4"
										></circle>
										<path
											class="opacity-75"
											fill="currentColor"
											d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
										></path>
									</svg>
									{{ __("Signing Out...") }}
								</span>
							</button>
						</div>
					</div>
				</template>
			</Dialog>

			<!-- Success Dialog -->
			<Dialog
				v-model="uiStore.showSuccessDialog"
				:options="{
					title: successIsOrder
						? __('Sales Order Berhasil Dibuat')
						: __('Invoice Created Successfully'),
					size: 'md',
				}"
			>
				<template #body-content>
					<div class="text-center py-6">
						<div
							class="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-green-100"
						>
							<svg
								class="h-6 w-6 text-green-600"
								fill="none"
								stroke="currentColor"
								viewBox="0 0 24 24"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									stroke-width="2"
									d="M5 13l4 4L19 7"
								/>
							</svg>
						</div>
						<h3 class="mt-4 text-lg font-medium text-gray-900">
							{{
								successIsOrder
									? __("Sales Order {0} berhasil dibuat!", [
											uiStore.lastInvoiceNames.join(" + "),
										])
									: __("Invoice {0} created successfully!", [
											uiStore.lastInvoiceNames.join(" + "),
										])
							}}
						</h3>
						<div
							v-if="successIsOrder && uiStore.lastKodeGrup"
							class="mt-3 inline-flex flex-col items-center rounded-lg border border-orange-200 bg-orange-50 px-4 py-2"
						>
							<span class="text-xs text-orange-700">{{ __("Kode grup Sales Order") }}</span>
							<span class="font-mono text-lg font-bold text-orange-800">{{
								uiStore.lastKodeGrup
							}}</span>
						</div>
						<div
							v-if="successIsOrder"
							class="mx-auto mt-3 max-w-sm space-y-1 rounded-lg bg-gray-50 p-3 text-start text-sm"
							data-test="hasil-pesanan"
						>
							<div
								v-for="b in successOrderRows"
								:key="b.kunci"
								class="flex justify-between gap-4"
								:data-test="`hasil-${b.kunci}`"
							>
								<span class="text-gray-600">{{ __(b.label) }}</span>
								<span class="whitespace-nowrap font-medium text-gray-900">{{ b.nilai }}</span>
							</div>
						</div>
						<p v-else class="mt-2 text-sm text-gray-500">
							{{ __("Paid: {0}", [formatCurrency(uiStore.lastPaidAmount)]) }}
						</p>
					</div>
				</template>
				<template #actions>
					<div class="flex gap-2">
						<Button variant="subtle" @click="uiStore.showSuccessDialog = false">
							{{ __("Close") }}
						</Button>
						<TombolTandaTerima
							v-if="successIsOrder"
							:terpisah="uiStore.lastInvoiceNames.length > 1"
							:printing="printingInvoices"
							:offline="offlineStore.isOffline"
							@print="
								(mode) =>
									printInvoices(uiStore.lastInvoiceNames, { doctype: 'Sales Order', mode })
							"
						/>
						<Button
							v-else
							variant="solid"
							theme="blue"
							:loading="printingInvoices"
							:disabled="printingInvoices"
							@click="
								async () => {
									const result = await printInvoices(uiStore.lastInvoiceNames, {
										doctype: uiStore.lastDoctype,
									});
									if (result !== false) uiStore.showSuccessDialog = false;
								}
							"
						>
							{{ __("Print Invoice") }}
						</Button>
					</div>
				</template>
			</Dialog>

			<!-- Error Dialog -->
			<Dialog
				v-model="uiStore.showErrorDialog"
				:options="{ title: uiStore.errorDialogTitle || __('Error'), size: 'md' }"
			>
				<template #body-content>
					<div class="py-3">
						<p class="text-sm text-gray-700 whitespace-pre-line">
							{{ uiStore.errorDialogMessage || __("An unexpected error occurred.") }}
						</p>
						<div
							v-if="uiStore.errorDetails"
							class="mt-3 pt-3 border-t border-gray-200"
						>
							<p class="text-xs text-gray-500">{{ uiStore.errorDetails }}</p>
						</div>
					</div>
				</template>
				<template #actions>
					<div class="flex justify-between items-center w-full">
						<Button
							v-if="
								uiStore.errorRetryAction === 'sync' &&
								uiStore.errorRetryActionData?.failedInvoiceId
							"
							variant="outline"
							theme="red"
							@click="handleDeleteFailedInvoice"
						>
							{{ __("Delete Invoice") }}
						</Button>
						<div v-else></div>
						<div class="flex gap-2">
							<Button variant="subtle" @click="uiStore.clearError()">
								{{ __("Close") }}
							</Button>
							<Button
								v-if="uiStore.errorRetryAction"
								variant="solid"
								@click="handleErrorRetry"
							>
								{{ __("Try Again") }}
							</Button>
						</div>
					</div>
				</template>
			</Dialog>

			<!-- Clear Cache Overlay -->
			<ClearCacheOverlay
				ref="clearCacheOverlayRef"
				:show="showClearCacheDialog"
				@cancel="showClearCacheDialog = false"
				@confirm="confirmClearCache"
			/>

			<!-- Footer: in the column flow, so banners above never push the cart under it -->
			<POSFooter v-if="!mobileRole" />
		</template>

		<!-- Session Lock Screen (outside v-if/v-else so it renders even during loading) -->
		<SessionLockScreen />
	</div>
</template>

<script>
// Module-scoped init guard — prevents redundant heavy initialization
// when component remounts due to translationVersion changes.
// Tracks the profile+shift key so a user/shift change correctly re-initializes.
let _initializedKey = null;
let _posInitPromise = null;
// Phone layout body class: how many mounted POSSale instances want it (see setMobileUiOwner)
let mobileUiOwners = 0;
</script>

<script setup>
import ShiftClosingDialog from "@/components/ShiftClosingDialog.vue";
import ChangePasswordDialog from "@/components/common/ChangePasswordDialog.vue";
import ShiftOpeningDialog from "@/components/ShiftOpeningDialog.vue";
import KtHomePage from "@/components/mobile/KtHomePage.vue";
import KasusAuditPage from "@/components/mobile/audit/KasusAuditPage.vue";
import JobTintingPage from "@/components/mobile/tinting/JobTintingPage.vue";
import ShiftLamaNotice from "@/components/mobile/ShiftLamaNotice.vue";
import BranchDeliveryStatus from "@/components/mobile/BranchDeliveryStatus.vue";
import BranchTaxStatus from "@/components/mobile/BranchTaxStatus.vue";
import MobileMenuList from "@/components/mobile/MobileMenuList.vue";
import MobileInstallSheet from "@/components/mobile/MobileInstallSheet.vue";
import MobileShell from "@/components/mobile/MobileShell.vue";
import SpgOmsetPage from "@/components/mobile/SpgOmsetPage.vue";
import SpgOrdersPage from "@/components/mobile/SpgOrdersPage.vue";
import KtPesananTab from "@/components/mobile/KtPesananTab.vue";
import { saveRoute } from "@/utils/ktPesanan";
import TintaPage from "@/components/mobile/tinta/TintaPage.vue";
import StokGudangPage from "@/components/mobile/stok/StokGudangPage.vue";
import ReturPage from "@/components/mobile/retur/ReturPage.vue";
import ReturDialog from "@/components/mobile/retur/ReturDialog.vue";
import PemakaianTintaDialog from "@/components/sale/PemakaianTintaDialog.vue";
import PersetujuanDialog from "@/components/sale/PersetujuanDialog.vue";
import KasKecilDialog from "@/components/sale/KasKecilDialog.vue";
import KasKecilPage from "@/components/mobile/kaskecil/KasKecilPage.vue";
import PanduanDialog from "@/components/sale/PanduanDialog.vue";
import AmbilPesananDialog from "@/components/sale/AmbilPesananDialog.vue";
import TombolTandaTerima from "@/components/sale/TombolTandaTerima.vue";
import DraftSoDaftar from "@/components/so/DraftSoDaftar.vue";
import { DRAFT_SO, draftInvoice, draftSoChanged, serverMessage } from "@/utils/draftSo";
import TerimaTransferDialog from "@/components/sale/TerimaTransferDialog.vue";
import TransferShiftDialog from "@/components/sale/TransferShiftDialog.vue";
import SpgInvoicesDialog from "@/components/sale/SpgInvoicesDialog.vue";
import SpgOrdersDialog from "@/components/sale/SpgOrdersDialog.vue";
import OrderQrCameraDialog from "@/components/sale/OrderQrCameraDialog.vue";
import SpgQueueDialog from "@/components/sale/SpgQueueDialog.vue";
import { useBranchSpgs } from "@/composables/useBranchSpgs";
import { useQueuePolling } from "@/composables/useQueuePolling";
import SpgSaveOrderDialog from "@/components/sale/SpgSaveOrderDialog.vue";
import SpgFakturSheet from "@/components/sale/SpgFakturSheet.vue";
import SpgShiftDialog from "@/components/sale/SpgShiftDialog.vue";
import { openSpgOrderSlipWindow, printSpgOrderSlip } from "@/utils/printSpgOrder";
import { orderFromQrPayload } from "@/utils/posOrderCode";
import ClearCacheOverlay from "@/components/common/ClearCacheOverlay.vue";
import SessionLockScreen from "@/components/common/SessionLockScreen.vue";
import LoadingSpinner from "@/components/common/LoadingSpinner.vue";
import POSFooter from "@/components/common/POSFooter.vue";
import ManagementSlider from "@/components/pos/ManagementSlider.vue";
import POSHeader from "@/components/pos/POSHeader.vue";
import ApprovalPendingDialog from "@/components/sale/ApprovalPendingDialog.vue";
import CekBayarDialog from "@/components/sale/CekBayarDialog.vue";
import TransaksiMenungguDialog from "@/components/sale/TransaksiMenungguDialog.vue";
import SoSiapKirimDialog from "@/components/sale/SoSiapKirimDialog.vue";
import { EVENT as SIAP_KIRIM_EVENT, kabarBaru as kabarSiapKirim } from "@/utils/soSiapKirim";
import { useCekBayar } from "@/composables/useCekBayar";
import {
	doctypeOf,
	invoiceNames,
	jenisOf,
	tahanHarga,
	TRANSFER_DITERIMA_EVENT,
} from "@/utils/cekBayar";
import { hasilPesananBaris } from "@/utils/hasilPesanan";
import BatchSerialDialog from "@/components/sale/BatchSerialDialog.vue";
import CouponDialog from "@/components/sale/CouponDialog.vue";
import CreateCustomerDialog from "@/components/sale/CreateCustomerDialog.vue";
import CustomerDialog from "@/components/sale/CustomerDialog.vue";
import DraftInvoicesDialog from "@/components/sale/DraftInvoicesDialog.vue";
import InvoiceCart from "@/components/sale/InvoiceCart.vue";
import InvoiceHistoryDialog from "@/components/sale/InvoiceHistoryDialog.vue";
import ShiftHistoryDialog from "@/components/sale/ShiftHistoryDialog.vue";
import ItemSelectionDialog from "@/components/sale/ItemSelectionDialog.vue";
import ItemAddonDialog from "@/components/sale/ItemAddonDialog.vue";
import TintingDialog from "@/components/sale/TintingDialog.vue";
import TintChoiceDialog from "@/components/sale/TintChoiceDialog.vue";
import { loadCachedAddonCatalog } from "@/utils/itemAddons";
import ItemsSelector from "@/components/sale/ItemsSelector.vue";
import OffersDialog from "@/components/sale/OffersDialog.vue";
import OfflineInvoicesDialog from "@/components/sale/OfflineInvoicesDialog.vue";
import PaymentDialog from "@/components/sale/PaymentDialog.vue";
import PromotionManagement from "@/components/sale/PromotionManagement.vue";
import WarehouseAvailabilityDialog from "@/components/sale/WarehouseAvailabilityDialog.vue";
import POSSettings from "@/components/settings/POSSettings.vue";
import InvoiceManagement from "@/components/invoices/InvoiceManagement.vue";
import InvoiceDetailDialog from "@/components/invoices/InvoiceDetailDialog.vue";
import { useRealtimeStock } from "@/composables/useRealtimeStock";
import { useSessionLock } from "@/composables/useSessionLock";
import { useDialog } from "@/composables/useDialogState";
import { usePOSEvents } from "@/composables/usePOSEvents";
import { useLocale } from "@/composables/useLocale";
import { session } from "@/data/session";
import { useUserData } from "@/data/user";
import { parseError } from "@/utils/errorHandler";
import { cleanupUserSession } from "@/utils/sessionCleanup";
import { offlineWorker } from "@/utils/offline/workerClient";
import { cacheOfflineReceiptPayload } from "@/utils/offline/offlineReceiptCache";
import { roundCurrency, formatCurrency as formatCurrencyUtil } from "@/utils/currency";
import { cartBarAmount, nextMobileTab } from "@/components/mobile/mobileHelpers";
import { splitSubmissionItems } from "@/utils/saleSplit";
import { offlineOrderFields } from "@/utils/offlineOrder";
import { lepasKeranjang } from "@/utils/penjualanDitahan";
import { cacheInvoiceHistory, getCachedInvoiceHistory, removeCachedInvoices } from "@/utils/offline/sync";
import {
	hydrateLocalOnlyInvoice,
	printInvoice,
	printInvoiceByName,
	printInvoiceBatch,
	printOrderReceipts,
	autoPrintOrderReceipts,
	printWithSilentFallback,
} from "@/utils/printInvoice";
import { qzConnected, connect as qzConnect, disconnect as qzDisconnect } from "@/utils/qzTray";

import { Button, Dialog, FeatherIcon, createResource } from "frappe-ui";
import { call } from "@/utils/apiWrapper";
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from "vue";

/**
 * Sales approval (nextend) — a sale below the item's selling price is held as a
 * draft until the jenjang (Kepala Toko → Manager Pembelian → CEO) signs off.
 */
const showApprovalDialog = ref(false);
const approvalInfo = ref({});

/**
 * Server pushes the verdict so the cashier does not have to keep pressing
 * "Cek Status" while a customer waits. Same transport the stock updates use
 * (window.frappe.realtime); the button stays as a manual fallback for when
 * the socket is not connected.
 */
const APPROVAL_EVENT = "nextend_sales_approval_update";

async function handleApprovalRealtime(payload) {
	if (payload?.pos_order && shiftStore.isSpgMode) {
		refreshSpgOrders();
		if (payload.status === "Approved") {
			showSuccess(__("Pesanan {0} sudah disetujui dan siap dibayar di kasir", [payload.pos_order]));
		} else {
			showWarning(__("Pesanan {0} ditolak. Lihat alasannya di Pesanan Saya", [payload.pos_order]));
		}
		return;
	}
	const info = approvalInfo.value;
	const doctype = info.doctype || "Sales Invoice";
	const names = [info.name, ...(info.orders || info.invoices || []).map((row) => row.name)];
	if (!payload?.invoice || !names.includes(payload.invoice) || (payload.doctype && payload.doctype !== doctype)) {
		// A sale no longer in the dialog: the list refresh announces it once issued.
		if (!payload?.invoice || shiftStore.isSpgMode) return;
		if (payload.status === "Rejected")
			showWarning(__("Harga {0} ditolak. Buka Transaksi belum selesai.", [payload.invoice]));
		menungguReloadKey.value += 1;
		await loadMenunggu();
		return;
	}
	try {
		const status = await call("nextend.sales_approval.pos_next_bridge.get_pos_approval_status", {
			invoice_name: info.name,
			doctype,
		});
		if (approvalInfo.value.name === info.name && (approvalInfo.value.doctype || "Sales Invoice") === doctype) {
			await handleApprovalStatus(status);
		}
		await loadMenunggu();
	} catch (error) {
		log.warn("Failed to refresh approval status", error);
	}
}

// nextend Treasury: treasury found no money for a transfer this cashier took
// (nextend.treasury.realtime.KASIR_EVENT, sent to this user only).
const TRANSFER_REJECTED_EVENT = "nextend_transfer_ditolak";

function handleTransferRejected(payload) {
	if (!payload) return;
	loadMenunggu();
	menungguReloadKey.value += 1;
	showWarning(
		__("Transfer {0} {1} ditolak treasury: {2}", [
			payload.pengirim,
			formatCurrency(payload.total || 0),
			payload.alasan || "",
		])
	);
}

/**
 * nextend cek bayar: sales held until treasury accepts the transfer. The count
 * feeds the menu badge and banner; the dialog shows one sale, the list all of
 * this shift's (Menunggu / Ditolak / Gagal terbit).
 */
const cekBayar = useCekBayar();
const MENUNGGU_POLL_MS = 60_000;
const PERLU_AKSI = ["ditolak", "gagal_terbit", "harga_ditolak"];
// Nota names already announced as issued, so the list refresh does not repeat it.
const sudahDikabari = new Set();
const showCekDialog = ref(false);
const cekInfo = ref({});
const cekStartGanti = ref(false);
const showMenungguDialog = ref(false);
const menunggu = ref({ jumlah: 0, rows: [] });
const menungguReloadKey = ref(0);
let menungguTimer = null;
// Sales the cashier must act on (rejected, or accepted but not issued).
const menungguPerluAksi = computed(
	() => (menunggu.value.rows || []).filter((r) => PERLU_AKSI.includes(r.keadaan)).length
);
// Badge of "Riwayat Sales Invoice": notas only (not orders or payments).
const notaRiwayat = computed(() => {
	const rows = (menunggu.value.rows || []).filter((r) => ["nota", "pengiriman"].includes(jenisOf(r)));
	const ditolak = rows.filter((r) => PERLU_AKSI.includes(r.keadaan)).length;
	return { ditolak, menunggu: rows.length - ditolak };
});
// The open history popup reloads when treasury decides.
const menungguKey = computed(() =>
	(menunggu.value.rows || []).map((r) => `${r.name}:${r.keadaan}`).join()
);
// Modes treasury checks (nextend get_kasir_setup, cached by the payment dialog).
const perluCekModes = ref([]);

function readPerluCekModes() {
	try {
		const setup = JSON.parse(localStorage.getItem("nextend_transfer_setup") || "null");
		return setup?.perlu_cek ?? setup?.modes ?? [];
	} catch {
		return [];
	}
}
// A sale issued while the payment dialog is open waits for it to close.
let cekTertunda = null;

async function loadMenunggu() {
	if (shiftStore.isSpgMode || !shiftStore.hasOpenShift) return;
	const data = await cekBayar.daftarMenunggu(cartStore.posProfile, { silent: true });
	if (data) terapkanMenunggu(data);
}

// A price-held sale that left the list was issued (or cancelled: then nothing to say).
function terapkanMenunggu(data) {
	const sebelumnya = (menunggu.value.rows || []).filter(tahanHarga);
	menunggu.value = data;
	const masih = new Set((data.rows || []).map((r) => r.name));
	for (const row of sebelumnya) if (!masih.has(row.name)) kabariDisetujui(row);
}

async function kabariDisetujui(row) {
	const names = invoiceNames(row);
	let status;
	try {
		status = await call("nextend.sales_approval.pos_next_bridge.get_pos_approval_status", {
			invoice_name: row.name,
			doctype: doctypeOf(row),
		});
	} catch (error) {
		log.warn("Failed to check an approved sale", error);
		return;
	}
	if (!status?.invoice_submitted || names.some((n) => sudahDikabari.has(n))) return;
	if (names.includes(approvalInfo.value.name)) {
		await handleApprovalStatus(status);
		return;
	}
	handleCekChanged(status.transaction);
	showSuccess(__("Disetujui. {0} terbit.", [names.join(" + ")]));
	bukaCek({ ...status.transaction, disetujui: true });
}

function bukaMenunggu() {
	showMenungguDialog.value = true;
}

function bukaCek(info, { ganti = false } = {}) {
	// Price-held sales have no transfer to show: their actions are on the list.
	if (tahanHarga(info)) return bukaMenunggu();
	if (uiStore.showPaymentDialog) {
		cekTertunda = { info, ganti };
		return;
	}
	showMenungguDialog.value = false;
	perluCekModes.value = readPerluCekModes();
	cekInfo.value = { ...info };
	cekStartGanti.value = ganti;
	showCekDialog.value = true;
}

// Terima Transfer / Tambah DP paid by a mode treasury must check: shown like a held sale.
function handleMenungguBaru(result) {
	showTerimaTransferDialog.value = false;
	showAmbilPesananDialog.value = false;
	loadMenunggu();
	bukaCek(result);
}

// A Sales Order delivery from another branch waits for the Kepala Toko: the nota stays a draft.
function handlePengirimanDitahan(result) {
	showAmbilPesananDialog.value = false;
	approvalInfo.value = result;
	showApprovalDialog.value = true;
}

function handleCekChanged(result) {
	if (result?.status === "terbit") for (const n of invoiceNames(result)) sudahDikabari.add(n);
	loadMenunggu();
	if (result?.status !== "terbit") return;
	stockStore.refresh(null, shiftStore.profileWarehouse).catch(() => {});
	loadInvoiceHistoryData().catch((err) => log.debug("Background invoice cache refresh failed:", err));
}

// Treasury accepted a transfer of this cashier: the nota is issued (or failed to).
// The open dialog updates itself; otherwise show the sale so it can be printed.
async function handleTransferDiterima(payload) {
	loadMenunggu();
	menungguReloadKey.value += 1;
	const name = payload?.invoices?.[0];
	if (!name) return;
	if (showCekDialog.value && invoiceNames(cekInfo.value).some((n) => payload.invoices.includes(n))) return;
	// The transfer may hold a nota, a Sales Order group or a payment of bills.
	const doctype = payload.doctypes?.[name] || "Sales Invoice";
	const result = await cekBayar.statusCek(name, { silent: true, doctype });
	if (!result) {
		showSuccess(__("Transfer {0} diterima treasury.", [payload.pengirim || payload.transfer]));
		return;
	}
	handleCekChanged(result);
	if (result.status === "terbit") {
		showSuccess(__("Transfer {0} diterima treasury. {1} terbit.", [payload.pengirim || "", result.name]));
	} else {
		showWarning(result.message);
	}
	bukaCek(result);
}

/**
 * nextend SO Siap Kirim: group Sales Orders whose goods are reserved. Badge,
 * banner on open, toast when the count rises (realtime + poll as fallback).
 */
const SIAP_KIRIM_POLL_MS = 5 * 60_000;
const showSiapKirimDialog = ref(false);
const siapKirim = ref({ jumlah: 0, rows: [] });
const siapKirimLoading = ref(false);
const siapKirimDitutupPada = ref(0);
const ambilKode = ref("");
let siapKirimTimer = null;

async function loadSiapKirim({ kabari = false } = {}) {
	if (!shiftStore.hasOpenShift || offlineStore.isOffline || !cartStore.posProfile) return;
	siapKirimLoading.value = true;
	try {
		const data = await call("nextend.penjualan_grup.siap_kirim.daftar_siap_kirim", {
			pos_profile: cartStore.posProfile,
		});
		if (!data) return;
		const teks = kabari ? kabarSiapKirim(siapKirim.value.jumlah, data.jumlah) : null;
		siapKirim.value = data;
		if (data.jumlah < siapKirimDitutupPada.value) siapKirimDitutupPada.value = data.jumlah;
		if (teks) showInfo(teks);
	} catch {
		// Offline atau nextend tanpa fitur ini: menu tetap tanpa angka.
	} finally {
		siapKirimLoading.value = false;
	}
}

function bukaSiapKirim() {
	showSiapKirimDialog.value = true;
}

function kirimSiap(kode) {
	showSiapKirimDialog.value = false;
	ambilKode.value = kode;
	showAmbilPesananDialog.value = true;
}

function handleSiapKirimRealtime(payload) {
	if (payload?.status)
		showInfo(__("{0}: pesanan {1} ({2}). Buka menu SO Siap Kirim.", [payload.status, payload.kode_grup, payload.customer_name || ""]));
	loadSiapKirim();
}

onMounted(() => {
	window.frappe?.realtime?.on(SIAP_KIRIM_EVENT, handleSiapKirimRealtime);
	loadSiapKirim();
	loadSoAktif();
	siapKirimTimer = setInterval(() => {
		loadSiapKirim({ kabari: true });
		loadSoAktif();
	}, SIAP_KIRIM_POLL_MS);
});

onUnmounted(() => {
	window.frappe?.realtime?.off(SIAP_KIRIM_EVENT, handleSiapKirimRealtime);
	clearInterval(siapKirimTimer);
});

onMounted(() => {
	window.frappe?.realtime?.on(APPROVAL_EVENT, handleApprovalRealtime);
	window.frappe?.realtime?.on(TRANSFER_REJECTED_EVENT, handleTransferRejected);
	window.frappe?.realtime?.on(TRANSFER_DITERIMA_EVENT, handleTransferDiterima);
	window.frappe?.realtime?.on(PERSETUJUAN_EVENT, handlePersetujuanRealtime);
	window.frappe?.realtime?.on(NOTA_DIBATALKAN_EVENT, handleNotaDibatalkan);
	window.frappe?.realtime?.on(REFERENSI_DOBEL_EVENT, handleReferensiDobel);
	loadMenunggu();
	// Cadangan bila socket putus: angka Transaksi Menunggu tetap segar.
	menungguTimer = setInterval(() => {
		if (offlineStore.isOffline) return;
		loadMenunggu();
		loadKasusJumlah();
	}, MENUNGGU_POLL_MS);
	loadPersetujuan();
	// Cadangan bila socket putus: tetap segar tiap menit.
	persetujuanTimer = setInterval(() => persetujuan.value.penyetuju && loadPersetujuan({ kabari: true }), PERSETUJUAN_POLL_MS);
});

onUnmounted(() => {
	window.frappe?.realtime?.off(APPROVAL_EVENT, handleApprovalRealtime);
	window.frappe?.realtime?.off(TRANSFER_REJECTED_EVENT, handleTransferRejected);
	window.frappe?.realtime?.off(TRANSFER_DITERIMA_EVENT, handleTransferDiterima);
	clearInterval(menungguTimer);
	window.frappe?.realtime?.off(PERSETUJUAN_EVENT, handlePersetujuanRealtime);
	window.frappe?.realtime?.off(NOTA_DIBATALKAN_EVENT, handleNotaDibatalkan);
	window.frappe?.realtime?.off(REFERENSI_DOBEL_EVENT, handleReferensiDobel);
	clearInterval(persetujuanTimer);
});

/**
 * The cashier gave up waiting. The draft and its approval request are gone
 * server-side, so the till returns to a clean cart.
 */
function handleApprovalCancelled(invoiceName, pesan) {
	// Keranjang sudah dilepas saat nota ditahan; isinya sekarang milik pelanggan berikutnya.
	showWarning(pesan || __("Transaksi {0} dibatalkan.", [invoiceName]));
	loadMenunggu();
}

async function handleApprovalStatus(status) {
	const info = approvalInfo.value;
	if (!info.name || !status?.found) return;
	const transaction = status.transaction;
	const doctype = info.doctype || transaction?.doctype || "Sales Invoice";
	const isOrder = doctype === "Sales Order";
	const awaitingTransfer = status.status === "Approved" && transaction?.status === "menunggu_cek";
	if (!awaitingTransfer && (!status.invoice_submitted || (isOrder && !status.orders?.length))) {
		if (isOrder && status.status === "Pending") showApprovalDialog.value = true;
		approvalInfo.value = {
			...info,
			approval_status: status.status,
			approval_rejected: status.status === "Rejected",
			release_message: status.release_message,
			pending_role: status.pending_role,
			rejection_reason: status.rejection_reason,
		};
		if (status.status === "Rejected" && !showApprovalDialog.value) {
			showWarning(__("Approval untuk {0} ditolak.", [info.name]));
		}
		return;
	}

	showApprovalDialog.value = false;
	approvalInfo.value = {};
	if (awaitingTransfer) {
		bukaCek(transaction);
		loadMenunggu();
		return;
	}

	handleCekChanged(transaction);
	if (isOrder) {
		const orders = status.orders;
		const names = orders.map((order) => order.name);
		const total = orders.reduce((sum, o) => sum + (o.rounded_total || o.grand_total || 0), 0);
		// Uang yang diterima dari pelanggan, bukan jumlah uang muka tiap SO (kelebihan PT yang
		// dibayarkan tunai ke SO CV akan terhitung dua kali).
		const paid = transaction?.dibayar ?? orders.reduce((sum, o) => sum + (o.advance_paid || 0), 0);
		uiStore.showSuccess(names, total, paid, {
			doctype,
			kodeGrup: orders[0].nextend_kode_grup || "",
			kembalian: transaction?.kembalian,
			pindahTunai: transaction?.pindah_tunai,
		});
		showSuccess(__("Approval selesai. Sales Order {0} terbit.", [names.join(" + ")]));
		await cetakPesananOtomatis(names);
		return;
	}

	const names = transaction?.invoices?.map((row) => row.name) || [info.name];
	uiStore.showSuccess(names, transaction?.grand_total || 0, transaction?.dibayar, {
		doctype,
		kodeGrup: transaction?.kode_grup,
	});
	if (shiftStore.autoPrintEnabled || posSettingsStore.silentPrint) {
		try {
			await printInvoices(names, { doctype, throwOnError: true });
		} catch (error) {
			log.error("Approval print error:", error);
			showWarning(__("Dokumen sudah terbit. Gunakan tombol Cetak untuk mencoba lagi."));
		}
	}
}
import { useToast } from "@/composables/useToast";
import { confirmAction } from "@/composables/useConfirm";
import { haptic } from "@/composables/useHaptics";
import { runTabTransition } from "@/composables/useTabTransition";

import { useCustomerSearchStore } from "@/stores/customerSearch";
import { useItemSearchStore } from "@/stores/itemSearch";
import { useStockStore } from "@/stores/stock";
// Pinia Stores
import { usePOSCartStore } from "@/stores/posCart";
import { usePOSDraftsStore } from "@/stores/posDrafts";
import { usePOSSettingsStore } from "@/stores/posSettings";
import { usePOSShiftStore } from "@/stores/posShift";
import { usePOSSyncStore } from "@/stores/posSync";
import { usePOSUIStore } from "@/stores/posUI";
import { useBootstrapStore } from "@/stores/bootstrap";
import { logger } from "@/utils/logger";
import {
	cartStockQty,
	hasWarehouseChoice,
	pickSessionWarehouse,
} from "@/utils/stockValidator";

// Initialize stores
const cartStore = usePOSCartStore();
const shiftStore = usePOSShiftStore();

// The shift is loaded after mount: fill the "Transaksi Menunggu" badge as soon as it is known.
// Declared after shiftStore: an earlier watch read it before initialisation (TDZ) and never tracked.
watch(
	() => shiftStore.hasOpenShift,
	(open) => open && loadMenunggu()
);

const uiStore = usePOSUIStore();
const offlineStore = usePOSSyncStore();
const draftsStore = usePOSDraftsStore();
const posSettingsStore = usePOSSettingsStore();
const itemStore = useItemSearchStore();
const stockStore = useStockStore();
const customerSearchStore = useCustomerSearchStore();
const bootstrapStore = useBootstrapStore();
// Note: settingsStore is an alias to posSettingsStore (same Pinia store singleton)
const settingsStore = posSettingsStore;

// Watches below read uiStore/shiftStore: they must come after those consts (earlier they hit the
// temporal dead zone, logged a ReferenceError on load and never tracked).
watch(
	() => uiStore.showPaymentDialog,
	(open) => {
		if (open || !cekTertunda) return;
		const { info, ganti } = cekTertunda;
		cekTertunda = null;
		bukaCek(info, { ganti });
	}
);

watch(
	() => [shiftStore.hasOpenShift, cartStore.posProfile],
	([open]) => {
		if (!open) return;
		loadSiapKirim();
		loadSoAktif();
	}
);

// Real-time stock updates
const { onStockUpdate } = useRealtimeStock();

// Session lock (inactivity + tab-refocus)
const {
	isLocked: isSessionLocked,
	lock: lockSession,
	configure: configureSessionLock,
	startActivityTracking,
	stopActivityTracking,
} = useSessionLock();

// POS Events system
const {
	onWarehouseChanged,
	onPricingChanged,
	onStockPolicyChanged,
	onSettingsChanged,
	onSalesOperationsChanged,
} = usePOSEvents();

// Initialize toast
const { showSuccess, showCartSuccess, showError, showWarning, showInfo } = useToast();

// Initialize logger
const log = logger.create("POSSale");

// User data composable
const { userName, userImage } = useUserData();

// Locale composable for RTL support
const { isRTL } = useLocale();

// Component refs
const itemsSelectorRef = ref(null);
const offersDialogRef = ref(null);
const containerRef = ref(null);
const dividerRef = ref(null);
const pendingPaymentAfterCustomer = ref(false);
const logoutAfterClose = ref(false);
const editCustomer = ref(null); // Customer being edited (null for create mode)
const showClearCacheDialog = ref(false);
const clearCacheOverlayRef = ref(null);

// Debounce timer for offer reapplication
const offerReapplyTimer = ref(null);

// Performance: Cache previous cart state to avoid unnecessary reapplications
let previousCartHash = "";

// Tracks the in-flight edit of a queued offline invoice. Set by
// handleEditOfflineInvoice, consumed by the offline branch of
// handlePaymentCompleted to supersede the original row, and cleared
// whenever the edit is abandoned (cart cleared without checkout).
let editingOfflineContext = null;

// Structural cart hash for the offer re-apply watcher.
// Do NOT include rate / discount_% / discount_amount: apply_offers and
// coupon revalidation write those fields, which would re-trigger this
// watcher and flicker "offer removed / offer applied" in a loop.
function computeCartHash() {
	return cartStore.invoiceItems
		.filter((i) => !i.is_free_item)
		.map(
			(i) =>
				`${i.item_code}-${i.quantity}-${i.price_list_rate || 0}-${i.uom || ""}-${
					i.warehouse || ""
				}`
		)
		.join("|");
}

// Add on dialog (Add On Jual: services charged on top of a cart line - see utils/itemAddons)
const showAddonDialog = ref(false);
const addonDialogItem = ref(null);

function openAddonDialog(item) {
	addonDialogItem.value = item;
	showAddonDialog.value = true;
}

function handleAddonsSaved(addons) {
	const item = addonDialogItem.value;
	if (!item) return;
	cartStore.setItemAddons(item.line_id || item.item_code, item.uom, addons);
}

// Same colour again or another colour (posCart.pendingTintChoice, TintChoiceDialog)
function handleTintChoice(choice) {
	const line = cartStore.resolveTintChoice(choice);
	if (line) showCartSuccess(__("{0} added to cart", [line.item_name]));
}

// Tinting dialog (base + tinta mixed by the machine - see utils/itemAddons)
const showTintingDialog = ref(false);
const tintingDialogItem = ref(null);

function openTintingDialog(item) {
	tintingDialogItem.value = item;
	showTintingDialog.value = true;
}

async function handleTintingSaved(tinting, rate = null) {
	const item = tintingDialogItem.value;
	if (!item) return;
	const lineRef = item.line_id || item.item_code;
	const result = cartStore.setItemTinting(lineRef, item.uom, tinting);
	if (result && !result.ok) {
		showError(result.reason);
		return;
	}
	if (rate === null) return;
	// Open price set in the tinta dialog: tracked like an edit from EditItemDialog
	const priceListRate = item.price_list_rate || item.rate;
	const edited = rate !== priceListRate;
	await cartStore.updateItemDetails(
		lineRef,
		{
			rate,
			price_list_rate: priceListRate,
			is_rate_manually_edited: edited ? 1 : 0,
			original_rate: edited ? priceListRate : null,
		},
		item.uom
	);
}

// Promotion dialog
const showPromotionManagement = ref(false);

// Settings dialog
const showPOSSettings = ref(false);

// Stock Lookup dialog (Products menu)
const showStockLookup = ref(false);

// Invoice Management dialog
const showInvoiceManagement = ref(false);

// Invoice Detail dialog
const showInvoiceDetail = ref(false);
const selectedInvoiceForView = ref(null);

// Invoice history data (used by InvoiceManagement component)
const invoiceHistoryData = ref([]);

// Shift History dialog
const showShiftHistoryDialog = ref(false);

// Stock sync status
const isStockSyncActive = ref(false);

// Warehouses state and resource
const warehousesList = ref([]);

const warehousesResource = createResource({
	url: "pos_next.api.pos_profile.get_warehouses",
	makeParams() {
		return {
			pos_profile: shiftStore.profileName,
		};
	},
	auto: false,
	onSuccess(data) {
		const warehouses = data?.message || data || [];
		warehousesList.value = warehouses;
	},
	onError(error) {
		log.error("Error loading warehouses:", error);
		warehousesList.value = [];
	},
});

// Watch for profile changes to load warehouses
watch(
	() => shiftStore.profileName,
	(newProfile) => {
		if (newProfile) {
			warehousesResource.reload();
		}
	},
	{ immediate: true }
);

// Computed for warehouses - returns all warehouses for the company
const profileWarehouses = computed(() => {
	if (warehousesList.value.length > 0) {
		return warehousesList.value.map((w) => ({
			name: w.name,
			warehouse: w.warehouse_name || w.name,
		}));
	}
	// Fallback to profile warehouse if API hasn't loaded yet
	if (shiftStore.profileWarehouse) {
		return [
			{
				name: shiftStore.profileWarehouse,
				warehouse: shiftStore.profileWarehouse,
			},
		];
	}
	return [];
});

// SPG runs on a cashier's shift: no drafts, returns, history or closing it.
const canAccessShiftActions = computed(() => shiftStore.hasOpenShift && !shiftStore.isSpgMode);
const showSpgShiftDialog = ref(false);
const showSpgOrdersDialog = ref(false);
const spgOrdersDialogRef = ref(null);
// SPG: invoices credited to their Sales Person (instead of the cashier's history)
const showSpgInvoicesDialog = ref(false);
const showPemakaianTintaDialog = ref(false);
const OperasionalToko = defineAsyncComponent(() => import("@/components/operations/OperasionalToko.vue"));
const { isOpen: showOperations, cleanup: cleanupOperationsDialog } = useDialog("pos-operations");
onUnmounted(cleanupOperationsDialog);
const { isOpen: showChangePasswordDialog, cleanup: cleanupPasswordDialog } = useDialog("change-password");
onUnmounted(cleanupPasswordDialog);
const operationsOpened = ref(false);
const operationsContext = ref(null);
const operationsInitialTab = ref("");
watch(showOperations, (open) => { if (open) operationsOpened.value = true; });
async function loadOperationsContext() {
	if (offlineStore.isOffline) return;
	try {
		const [base, supplierReturns] = await Promise.allSettled([
			call("nextend.purchasing.api.get_context"),
			call("nextend.purchasing.supplier_returns_pos.get_context"),
		]);
		const context = base.status === "fulfilled" && base.value ? base.value : { capabilities: {} };
		const returns = supplierReturns.status === "fulfilled" ? supplierReturns.value : null;
		context.capabilities.supplier_return_requests = Boolean(returns?.allowed);
		context.supplier_return_warehouses = returns?.warehouses || [];
		operationsContext.value = context.capabilities.requests || context.capabilities.check_receipts || context.capabilities.supplier_return_requests ? context : null;
	} catch {
		// Server authorization remains authoritative. No menu without a context.
	}
}
watch(() => offlineStore.isOffline, (offline) => { if (!offline) loadOperationsContext(); });

// nextend.persetujuan: antrean keputusan Kepala Toko (angka menu, banner, toast real-time)
const PERSETUJUAN_EVENT = "nextend_persetujuan";
const PERSETUJUAN_POLL_MS = 60_000;
const showPersetujuanDialog = ref(false);
const persetujuan = ref({ penyetuju: false, total: 0, jenis: [] });
// Banner muncul lagi bila antrean bertambah setelah ditutup.
const bannerDitutupPada = ref(0);
let persetujuanTimer = null;
const rincianPersetujuan = computed(() =>
	persetujuan.value.jenis
		.filter((row) => row.jumlah)
		.map((row) => `${row.label} ${row.jumlah}`)
		.join(", ")
);

async function loadPersetujuan({ kabari = false } = {}) {
	try {
		const data = await call("nextend.persetujuan.ringkasan");
		if (!data) return;
		const sebelum = persetujuan.value.total;
		persetujuan.value = data;
		if (data.total < bannerDitutupPada.value) bannerDitutupPada.value = data.total;
		if (kabari && data.total > sebelum) {
			showInfo(__("Permohonan baru menunggu persetujuan Anda ({0}).", [data.total]));
		}
	} catch {
		// Offline atau nextend tanpa fitur ini - menu tetap tersembunyi
	}
}

// Nota yang dibatalkan Kepala Toko: riwayat dimuat ulang dan salinan offline-nya dibuang,
// supaya tidak tampil Terbayar. (nextend.batal_nota)
const NOTA_DIBATALKAN_EVENT = "nextend_nota_dibatalkan";
const riwayatRefreshToken = ref(0);

function handleNotaDibatalkan(payload) {
	removeCachedInvoices(payload?.nota || []);
	riwayatRefreshToken.value += 1;
	loadInvoiceHistoryData().catch((err) => log.debug("Refresh riwayat setelah batal nota gagal:", err));
}

// No. referensi transfer dobel diputuskan Kepala Toko (nextend.referensi_dobel): angka transaksi menunggu.
const REFERENSI_DOBEL_EVENT = "nextend_referensi_dobel";

function handleReferensiDobel(payload) {
	loadMenunggu();
	if (payload?.status === "Disetujui") {
		showInfo(__("Kepala Toko menyetujui no. referensi transfer {0}. Menunggu treasury mengecek.", [payload.transfer]));
	}
}

function handlePersetujuanRealtime(payload) {
	// Hasil permohonan batal nota untuk kasir pengaju (Kepala Toko sudah memutuskan).
	if ((payload?.jenis === "batal_nota" || payload?.jenis === "tutup_shift") && payload.pesan) {
		showInfo(payload.pesan);
	}
	if (!persetujuan.value.penyetuju) return;
	loadPersetujuan({ kabari: payload?.action === "baru" });
}

// Beranda Kepala Toko: tap satu jenis membuka tab Setujui langsung di jenis itu. Jenis dikosongkan
// begitu tab ditinggalkan, jadi tap jenis yang sama lagi dari Beranda tetap terbaca.
const setujuiJenis = ref("");
function bukaSetujuiJenis(jenis) {
	setujuiJenis.value = jenis || "";
	goMobileTab("setujui");
}

function bukaPersetujuan() {
	if (mobileRole.value === "kt") {
		mobileTab.value = "setujui";
		return;
	}
	showPersetujuanDialog.value = true;
}
// nextend.pemakaian_tinta: menu only for SPG / kepala toko, online only
const tintaUsage = ref({ allowed: false, warehouses: [] });

async function loadTintaUsageContext() {
	try {
		tintaUsage.value =
			(await call("nextend.pemakaian_tinta.get_upload_context")) || tintaUsage.value;
	} catch {
		// Offline or nextend without this feature - the menu stays hidden
	}
}
const showKasKecilDialog = ref(false);
// nextend.kas_kecil: menu hanya untuk kepala toko/wakil cabang (kapasitas),
// tanpa shift kasir, online saja.
const kasKecil = ref({ allowed: false });
const taxStatusAllowed = ref(false);
async function loadTaxStatusContext() {
	try {
		taxStatusAllowed.value = Boolean((await call("nextend.tax_status.get_context"))?.allowed);
	} catch {
		taxStatusAllowed.value = false;
	}
}
// Phone layout (components/mobile): only SPG and Kepala Toko; null = today's layout
// (desktop, tablet and cashiers on a phone). Kepala Toko runs in the SPG order mode too.
const mobileRole = computed(() => {
	if (!uiStore.isMobileUi) return null;
	if (shiftStore.isKepalaToko) return "kt";
	if (shiftStore.isSpgMode) return "spg";
	return kasKecil.value.allowed ? "kt" : null;
});

// --- Phone layout state (components/mobile) ---
const mobileTab = ref("jual");
watch(mobileTab, (tab, lama) => {
	if (tab !== "setujui") setujuiJenis.value = "";
	if ((lama === "retur" || lama === "kasus") && dibukaDariAlamat) buangAlamat();
	if (lama === "kasus") kasusAwal.value = "";
	if (tab === "lainnya" || tab === "beranda") loadKasusJumlah();
});
// SPG: order saved on this phone, shown first (with its QR) in "Pesanan Saya"
const lastSavedSpgOrder = ref(null);
const showSpgFaktur = ref(false);
const selectedCustomerId = computed(() => cartStore.customer?.name || cartStore.customer || "");
const currentSpgFaktur = computed(() =>
	cartStore.spgFaktur?.customer === selectedCustomerId.value ? cartStore.spgFaktur : null
);
const spgFakturAvailable = computed(() => {
	// A Sales Order never carries the request: the cashier asks for it with the nota
	if (cartStore.targetDoctype === "Sales Order") return false;
	if (!shiftStore.isSpgMode || offlineStore.isOffline || !shiftStore.currentShift?.name ||
		!selectedCustomerId.value || selectedCustomerId.value === shiftStore.profileCustomer) return false;
	const { groups, native } = cartStore.saleSplit;
	const allocations = groups.length ? groups : [stockStore.scope.companyByWarehouse[native]];
	return allocations.some((allocation) => allocation?.is_pkp == null || Number(allocation.is_pkp));
});
watch(selectedCustomerId, () => {
	showSpgFaktur.value = false;
	if (shiftStore.isSpgMode && !currentSpgFaktur.value) cartStore.spgFaktur = null;
});
watch(spgFakturAvailable, (available) => {
	if (!available) showSpgFaktur.value = false;
});
const spgOrdersPageRef = ref(null);
const tintaInitialTab = ref("tuang");
const installSheetRef = ref(null);
// Phone Tinta page (components/mobile/tinta): its header title and back step
const tintaPageRef = ref(null);
const tintaTitle = ref("Tinta");
function tintaBack() {
	if (!tintaPageRef.value?.back()) goMobileTab("lainnya");
}

// Phone Stok Gudang page (components/mobile/stok): header title and back step
const stokPageRef = ref(null);
const stokTitle = ref("Stok Gudang");
function stokBack() {
	if (!stokPageRef.value?.back()) goMobileTab("lainnya");
}

// Retur barang (components/mobile/retur): tab di HP, dialog di layar lebar. Kepala Toko/Wakil.
const returPageRef = ref(null);
const returTitle = ref("Retur barang");
const showReturDialog = ref(false);
const bisaReturSupplier = computed(() =>
	Boolean(operationsContext.value?.capabilities?.supplier_return_requests)
);
function bukaRetur() {
	if (mobileRole.value) goMobileTab("retur");
	else showReturDialog.value = true;
}
function handleReturSupplier() {
	showReturDialog.value = false;
	handleMobileMenu("retur-supplier");
}
// --- Pertanyaan auditor (HP: halaman; kasir/desktop: dialog) ---
const kasusJumlah = ref(0);
const kasusAwal = ref("");
const showKasusDialog = ref(false);
const kasusPageRef = ref(null);
async function loadKasusJumlah() {
	if (offlineStore.isOffline) return;
	try {
		kasusJumlah.value = Number(await call("nextend.kasus_audit.jumlah_kasus_saya")) || 0;
	} catch {
		// Angka pelengkap: gagal dimuat tidak boleh mengganggu kasir.
	}
}
function bukaKasus(name = "") {
	kasusAwal.value = name;
	if (mobileRole.value) goMobileTab("kasus");
	else showKasusDialog.value = true;
}
watch(showKasusDialog, (buka) => {
	if (buka) return;
	kasusAwal.value = "";
	if (dibukaDariAlamat) buangAlamat();
});
onMounted(loadKasusJumlah);

// /pos/?buka=retur (alamat lama /retur): buka sekali, parameternya dibuang saat ditinggalkan.
let dibukaDariAlamat = false;
function bukaDariAlamat() {
	const params = new URLSearchParams(window.location.search);
	if (params.get("buka") === "kasus") {
		dibukaDariAlamat = true;
		bukaKasus(params.get("kasus") || "");
		return;
	}
	if (params.get("buka") !== "retur") return;
	if (!shiftStore.isKepalaToko) {
		showWarning(__("Retur barang hanya bisa diproses Kepala Toko atau Wakil cabang penjual."));
		buangAlamat();
		return;
	}
	dibukaDariAlamat = true;
	bukaRetur();
}
function buangAlamat() {
	dibukaDariAlamat = false;
	const url = new URL(window.location.href);
	url.searchParams.delete("buka");
	url.searchParams.delete("kasus");
	window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}
watch(showReturDialog, (buka) => {
	if (!buka && dibukaDariAlamat) buangAlamat();
});

// Halaman di bawah "Lainnya": tombol kembali di kepala layar.
const TAB_LAINNYA = ["tinta", "status-kiriman", "status-pajak", "stok-gudang", "retur", "tinting", "kasus"];
const BACK_TEST = {
	tinta: "tinta",
	"status-kiriman": "kiriman",
	"status-pajak": "pajak",
	"stok-gudang": "stok",
	retur: "retur",
	tinting: "job-tinting",
	kasus: "kasus",
};
function mobileBack() {
	if (mobileTab.value === "tinta") tintaBack();
	else if (mobileTab.value === "stok-gudang") stokBack();
	else if (mobileTab.value === "kasus") {
		if (!kasusPageRef.value?.back()) goMobileTab("lainnya");
	}
	else if (mobileTab.value !== "retur" || !returPageRef.value?.back()) goMobileTab("lainnya");
}

// The page is re-created when translations load (router-view :key); the new instance sets
// the body class before the old one unmounts, so count owners instead of removing blindly.
let ownsMobileUi = false;
const setMobileUiOwner = (owns) => {
	if (owns === ownsMobileUi) return;
	ownsMobileUi = owns;
	mobileUiOwners += owns ? 1 : -1;
	document.body.classList.toggle("pos-mobile-ui", mobileUiOwners > 0);
};
watch(
	mobileRole,
	(role) => {
		if (role) mobileTab.value = role === "spg" ? "jual" : "beranda";
		setMobileUiOwner(Boolean(role));
	},
	{ immediate: true }
);
onUnmounted(() => setMobileUiOwner(false));

// Kepala Toko making an order is part of the Pesanan tab in the nav
const mobileActiveTab = computed(() =>
	mobileRole.value === "kt" && mobileTab.value === "jual"
		? "pesanan"
		: TAB_LAINNYA.includes(mobileTab.value)
			? "lainnya"
			: mobileTab.value
);
const mobileBadges = computed(() => ({
	pesanan: spgOrdersCount.value + (shiftStore.isKepalaToko ? draftSoCount.value : 0),
	setujui: persetujuan.value.total,
	lainnya: kasusJumlah.value,
}));
const MOBILE_TITLES = {
	jual: "Jual",
	pesanan: "Pesanan Saya",
	omset: "Omset",
	lainnya: "Lainnya",
	"status-kiriman": "Antrian Kiriman",
	"status-pajak": "Antrian Pajak",
	beranda: "Beranda",
	kaskecil: "Kas Kecil",
	setujui: "Perlu Persetujuan",
	tinting: "Job tinting",
	kasus: "Kasus audit",
};
const mobileTitle = computed(() =>
	mobileRole.value === "kt" && mobileTab.value === "jual"
		? __("Buat pesanan")
		: mobileRole.value === "kt" && mobileTab.value === "pesanan"
			? __("Pesanan")
			: mobileTab.value === "tinta"
			? tintaTitle.value
			: mobileTab.value === "stok-gudang"
				? stokTitle.value
				: mobileTab.value === "retur"
					? returTitle.value
					: __(MOBILE_TITLES[mobileTab.value] || "")
);

// The desktop banners are hidden on the phone: show each one's news once as a toast
// when its count goes up (and is not already on screen from an earlier value).
const mobileNoticeSeen = { persetujuan: 0, siapKirim: 0, perluAksi: 0 };
watch(
	() => [
		mobileRole.value,
		persetujuan.value.total || 0,
		siapKirim.value.jumlah || 0,
		shiftStore.isSpgMode ? 0 : menungguPerluAksi.value || 0,
	],
	([role, approvals, ready, action]) => {
		if (!role) return;
		if (approvals > mobileNoticeSeen.persetujuan) {
			showInfo(__("Ada {0} permohonan menunggu persetujuan Anda: {1}.", [approvals, rincianPersetujuan.value]));
		}
		if (ready > mobileNoticeSeen.siapKirim) {
			showInfo(__("Ada {0} pesanan yang barangnya sudah siap dikirim.", [ready]));
		}
		if (action > mobileNoticeSeen.perluAksi) {
			showInfo(
				__("Ada {0} transaksi transfer yang perlu Anda selesaikan (ditolak treasury atau nota gagal terbit).", [action])
			);
		}
		mobileNoticeSeen.persetujuan = approvals;
		mobileNoticeSeen.siapKirim = ready;
		mobileNoticeSeen.perluAksi = action;
	},
	{ immediate: true }
);

const mobileMenuGroups = computed(() => {
	const tinta = tintaUsage.value.allowed;
	const canInstall = Boolean(installSheetRef.value?.canInstall);
	if (mobileRole.value === "spg") {
		return [
			{
				title: __("Audit"),
				items: [
					{ key: "kasus-audit", label: __("Pertanyaan auditor"), icon: "shield", badge: kasusJumlah.value, show: kasusJumlah.value > 0 },
				],
			},
			{
				title: __("Tinta"),
				items: [
					{ key: "tinta", label: __("Tuang, opname, unggah file"), icon: "droplet", show: tinta },
				],
			},
			{
				title: __("Jualan"),
				items: [
					{ key: "ganti-kasir", label: __("Ganti kasir tujuan"), icon: "repeat" },
					{ key: "pelanggan", label: __("Pelanggan baru"), icon: "user-plus" },
					{ key: "stok", label: __("Cek stok cabang lain"), icon: "search" },
					{ key: "status-kiriman", label: __("Antrian Kiriman"), icon: "truck" },
				{ key: "status-pajak", label: __("Antrian Pajak"), icon: "file-text", show: taxStatusAllowed.value },
					{ key: "operasional", label: __("Operasional · Permintaan / Cek barang"), icon: "clipboard", show: Boolean(operationsContext.value) },
				],
			},
			{
				title: __("Aplikasi"),
				items: [
					{ key: "ganti-password", label: __("Ganti Password"), icon: "lock" },
					{ key: "panduan", label: __("Panduan"), icon: "book" },
					{ key: "pasang", label: __("Pasang di layar HP"), icon: "download", show: canInstall },
					{ key: "keluar", label: __("Keluar"), icon: "log-out" },
				],
			},
		];
	}
	return [
		{
			title: __("Penjualan cabang"),
			items: [
				{ key: "ganti-kasir", label: __("Ganti kasir tujuan"), icon: "repeat", show: shiftStore.isSpgMode },
				{ key: "pelanggan", label: __("Pelanggan baru"), icon: "user-plus", show: shiftStore.isSpgMode },
				{
					key: "so-siap-kirim",
					label: __("SO siap kirim"),
					icon: "truck",
					badge: siapKirim.value.jumlah,
					show: shiftStore.hasOpenShift,
				},
				{ key: "riwayat-nota", label: __("Riwayat nota cabang"), icon: "file-text", show: shiftStore.hasOpenShift },
				{ key: "retur", label: __("Retur barang"), icon: "undo", show: shiftStore.isKepalaToko },
				{ key: "mutasi", label: __("Mutasi"), icon: "repeat", show: shiftStore.isKepalaToko },
				{ key: "operasional", label: __("Operasional · Permintaan / Cek barang"), icon: "clipboard", show: Boolean(operationsContext.value) },
			],
		},
		{
			title: __("Pantau"),
			items: [
				{ key: "status-tinta", label: __("Status tinta cabang"), icon: "droplet", show: tinta },
				{ key: "stok-gudang", label: __("Stok gudang"), icon: "box" },
				{ key: "status-kiriman", label: __("Antrian Kiriman"), icon: "truck" },
				{ key: "status-pajak", label: __("Antrian Pajak"), icon: "file-text", show: taxStatusAllowed.value },
				{ key: "tinting", label: __("Job tinting"), icon: "droplet" },
				{ key: "kasus-audit", label: __("Ringkasan kasus audit"), icon: "shield", badge: kasusJumlah.value },
				{ key: "dana-batal", label: __("Dana batal & transfer"), icon: "wallet" },
			],
		},
		{
			title: __("Lain-lain"),
			items: [
				{ key: "ganti-password", label: __("Ganti Password"), icon: "lock" },
				{ key: "panduan", label: __("Panduan"), icon: "book" },
				{ key: "pasang", label: __("Pasang di layar HP"), icon: "download", show: canInstall },
				{ key: "keluar", label: __("Keluar"), icon: "log-out" },
			],
		},
	];
});

function handleMobileNavigate(key) {
	if (key !== "pesanan") lastSavedSpgOrder.value = null;
	// Tapping "Jual" while already on it goes back from the cart to the catalog
	if (key === "jual" && nextMobileTab(key, mobileTab.value, uiStore.mobileActiveTab).backToItems) {
		uiStore.setMobileTab("items");
	}
	goMobileTab(key);
}

// Tab swap inside a view transition (cross-fade) on the phone layout; plain on desktop
function goMobileTab(key) {
	if (mobileTab.value === key) return;
	runTabTransition(() => {
		mobileTab.value = key;
	});
}

/** Kepala Toko: new order; the paying cashier is picked first. */
function buatPesanan() {
	goMobileTab("jual");
	if (!shiftStore.hasOpenShift) showSpgShiftDialog.value = true;
}

function handleMobileMenu(key) {
	switch (key) {
		case "mutasi":
			if (shiftStore.isKepalaToko) window.open("/mutasi", "_blank", "noopener,noreferrer");
			break;
		case "ganti-password":
			showChangePasswordDialog.value = true;
			break;
		case "status-pajak":
			if (!taxStatusAllowed.value) break;
			goMobileTab(key);
			break;
		case "status-kiriman":
		case "stok-gudang":
		case "retur":
			goMobileTab(key);
			break;
		case "tinta":
		case "status-tinta":
			goMobileTab("tinta");
			break;
		case "ganti-kasir":
			showSpgShiftDialog.value = true;
			break;
		case "pelanggan":
			handleCreateCustomer("");
			break;
		case "stok":
			showStockLookup.value = true;
			break;
		case "retur-supplier":
			if (!operationsContext.value?.capabilities?.supplier_return_requests) break;
			operationsInitialTab.value = "supplierReturns";
			showOperations.value = true;
			break;
		case "operasional":
			operationsInitialTab.value = "";
			showOperations.value = true;
			break;
		case "panduan":
			showPanduanDialog.value = true;
			break;
		case "keluar":
			uiStore.showLogoutDialog = true;
			break;
		case "pasang":
			installSheetRef.value?.open();
			break;
		case "so-siap-kirim":
			bukaSiapKirim();
			break;
		case "riwayat-nota":
			openHistoryDialog();
			break;
		case "kasus-audit":
			bukaKasus();
			break;
		case "tinting":
			goMobileTab("tinting");
			break;
		case "dana-batal":
			mobileTab.value = "setujui";
			break;
	}
}

// SPG edit: the dialog handler cancels the order and loads its items into the cart
const editingSpgOrder = ref("");
async function handleMobileEditOrder(name) {
	if (editingSpgOrder.value) return;
	editingSpgOrder.value = name;
	const wasEmpty = cartStore.isEmpty;
	try {
		await handleEditSpgOrder(name);
	} finally {
		editingSpgOrder.value = "";
	}
	if (wasEmpty && !cartStore.isEmpty) {
		lastSavedSpgOrder.value = null;
		uiStore.setMobileTab("cart");
		mobileTab.value = "jual";
	}
}

async function loadKasKecilContext() {
	try {
		kasKecil.value = (await call("nextend.kas_kecil.get_context")) || kasKecil.value;
	} catch {
		// Offline or nextend without this feature - the menu stays hidden
	}
}
// nextend.panduan: docs marked "Tampil di POS" that the user's roles may read.
// The menu is always shown; the list is fetched each time the dialog opens.
const showPanduanDialog = ref(false);
// nextend Treasury: one transfer for several COD notes / Sales Orders
const showAmbilPesananDialog = ref(false);
// SO Siap Kirim -> Kirim opens this dialog on one group; refresh the list after.
watch(showAmbilPesananDialog, (open) => {
	if (open) return;
	ambilKode.value = "";
	loadSiapKirim();
	loadSoAktif();
});

// Badge on the empty-cart "Sales Order" card: unpaid and active orders (one per order group).
const paymentDialogRef = ref(null);
const soAktifCount = ref(0);
// Something waiting (e.g. a Kepala Toko's unpaid order) is reachable even with the setting off
const soAktifEnabled = computed(
	() => posSettingsStore.allowSelectSalesOrder || soAktifCount.value > 0
);
async function loadSoAktif() {
	if (!shiftStore.hasOpenShift || offlineStore.isOffline || !cartStore.posProfile || shiftStore.isSpgMode) return;
	try {
		const jumlah = await call("nextend.penjualan_grup.api.hitung_pesanan_aktif", {
			pos_profile: cartStore.posProfile,
		});
		const drafts = await call(`${DRAFT_SO}.daftar_draft`, { pos_profile: cartStore.posProfile });
		soAktifCount.value = (Number(jumlah) || 0) + (drafts?.length || 0);
	} catch {
		// Offline, atau cabang tanpa Warehouse Group: kartu tampil tanpa angka.
	}
}

const showTerimaTransferDialog = ref(false);
// ...and merging several sales paid by one transfer into one for treasury
const showTransferShiftDialog = ref(false);
const panduanCategories = ref([]);
const panduanLoading = ref(false);
const panduanError = ref("");

async function loadPanduan() {
	panduanLoading.value = true;
	panduanError.value = "";
	try {
		panduanCategories.value =
			(await call("nextend.panduan.list_docs", { target: "pos" }))?.categories || [];
	} catch {
		panduanCategories.value = [];
		panduanError.value = __("Panduan tidak bisa dimuat. Periksa koneksi internet.");
	} finally {
		panduanLoading.value = false;
	}
}
watch(showPanduanDialog, (open) => open && loadPanduan());
const savingSpgOrder = ref(false);
const showSpgSaveDialog = ref(false);
// A walk-in (the POS Profile's customer) has no addresses of their own to offer
const spgOrderCustomer = computed(() => {
	const customer = cartStore.customer?.name || cartStore.customer;
	return customer && customer !== shiftStore.profileCustomer ? customer : "";
});

// SPG "Lepas diskon": offers, coupon, basket discount and row discounts all go
async function releaseSpgDiscounts() {
	if (cartStore.appliedOffers.length) await cartStore.removeOffer(null, shiftStore.currentProfile, null);
	if (cartStore.appliedCoupon) cartStore.removeDiscountFromCart();
	cartStore.additionalDiscount = 0;
	cartStore.invoiceItems.forEach((item) => {
		if (!item.discount_percentage && !item.discount_amount && !item.pricing_rules?.length) return;
		item.discount_percentage = 0;
		item.discount_amount = 0;
		item.pricing_rules = [];
		item.discount_source = "";
		cartStore.recalculateItem(item);
	});
	cartStore.rebuildIncrementalCache();
}

// A walk-in gets no offer or coupon: switching the SPG order to one lets go of what was applied
watch(spgOrderCustomer, async (customer) => {
	if (customer || !shiftStore.isSpgMode) return;
	const hadOffers = cartStore.appliedOffers.length > 0;
	const hadCoupon = Boolean(cartStore.appliedCoupon);
	if (!hadOffers && !hadCoupon) return;
	if (hadOffers) await cartStore.removeOffer(null, shiftStore.currentProfile, null);
	if (cartStore.appliedCoupon) cartStore.removeDiscountFromCart();
	showWarning(
		__("Customer Umum tidak bisa memakai penawaran atau kupon, jadi keduanya dilepas. Pilih customer bernama untuk memakainya lagi.")
	);
});

// SPG: own Pending orders waiting at the cashier (badge on "Pesanan Saya")
const spgOrdersCount = ref(0);
// Kepala Toko: unpaid draft Sales Orders of the branch, and the list shown in "Pesanan"
const draftSoCount = ref(0);
const ktSegment = ref("pesanan");
let spgOrderGroups = new Set();
let spgOrdersRefreshTimer = null;
let draftSoTimer = null;

function setSpgOrders(orders) {
	spgOrdersCount.value = orders.length;
	spgOrderGroups = new Set(orders.map((order) => order.warehouse_group));
}

const showDraftSoDialog = ref(false);
function openPesananSaya() {
	showSpgOrdersDialog.value = true;
}

async function refreshSpgOrders() {
	if (!shiftStore.isSpgMode || offlineStore.isOffline) {
		return;
	}
	if (shiftStore.isKepalaToko) {
		try {
			const drafts = await call(`${DRAFT_SO}.daftar_draft`, { pos_profile: cartStore.posProfile });
			draftSoCount.value = drafts?.length || 0;
		} catch (error) {
			log.warn("Failed to load draft Sales Orders", error);
		}
	}
	if (showSpgOrdersDialog.value) {
		// The open dialog reloads its list and reports the orders back
		spgOrdersDialogRef.value?.loadOrders();
		return;
	}
	if (spgOrdersPageRef.value) {
		// The open "Pesanan Saya" page reloads itself and reports the orders back
		spgOrdersPageRef.value.loadOrders();
		return;
	}
	try {
		setSpgOrders((await call("nextend.pos_order.get_my_orders")) || []);
	} catch (error) {
		log.warn("Failed to load SPG orders", error);
	}
}

watch(
	() => [shiftStore.isSpgMode && shiftStore.currentShift?.name, offlineStore.isOffline],
	([shiftName, isOffline]) => {
		setSpgOrders([]);
		draftSoCount.value = 0;
		if (shiftName && !isOffline) refreshSpgOrders();
	},
	{ immediate: true }
);

// Cashier: queue of Pending SPG orders in this shift's Warehouse Group
const showSpgQueueDialog = ref(false);
const spgQueueDialogRef = ref(null);
const spgQueueCount = ref(0);
let spgQueueGroup = null;
let spgQueueRefreshTimer = null;
const showOrderCameraDialog = ref(false);

// Direct sale: optional SPG (profile setting "Single"), list loaded once per shift
const { branchSpgs, loadBranchSpgs } = useBranchSpgs();
const directSpgChoices = computed(() =>
	canAccessShiftActions.value && posSettingsStore.isSingleSalesPerson ? branchSpgs.value : []
);
watch(
	() => [shiftStore.currentShift?.name, canAccessShiftActions.value, posSettingsStore.isSingleSalesPerson],
	([shiftName, allowed, single]) => {
		if (shiftName && allowed && single && !offlineStore.isOffline) loadBranchSpgs(shiftName);
	},
	{ immediate: true }
);

// An order was paid (or released): the cart empties, so refresh the badge without waiting for realtime
watch(
	() => cartStore.posOrder,
	(current, previous) => {
		if (previous && !current) setTimeout(refreshSpgQueue, 1000);
	}
);

// After the queue dialog closes the scanner keeps working: focus goes back to the search box
watch(showSpgQueueDialog, (open, wasOpen) => {
	if (wasOpen && !open) nextTick(() => itemsSelectorRef.value?.focusSearchInput?.());
});

function openSpgQueueDialog() {
	if (!canAccessShiftActions.value) {
		return;
	}
	showSpgQueueDialog.value = true;
}

async function refreshSpgQueue() {
	if (!canAccessShiftActions.value || offlineStore.isOffline) {
		return;
	}
	if (showSpgQueueDialog.value) {
		// The open dialog reloads its list and reports the count back
		spgQueueDialogRef.value?.loadOrders();
		return;
	}
	try {
		const queue = await call("nextend.pos_order.get_queue_orders", {
			pos_opening_shift: shiftStore.currentShift?.name,
		});
		spgQueueGroup = queue?.warehouse_group || null;
		spgQueueCount.value = queue?.orders?.length || 0;
	} catch (error) {
		log.warn("Failed to load SPG order queue", error);
	}
}

/** nextend publishes this whenever an order is created, cancelled, paid or expired. */
function handleSpgQueueEvent(data) {
	// The same event announces a created, paid or cancelled draft Sales Order
	if (shiftStore.isKepalaToko || !shiftStore.isSpgMode) {
		clearTimeout(draftSoTimer);
		draftSoTimer = setTimeout(() => {
			draftSoChanged();
			if (shiftStore.isKepalaToko) refreshSpgOrders();
			else loadSoAktif();
		}, 500);
		if (shiftStore.isKepalaToko) return;
	}
	if (shiftStore.isSpgMode) {
		// Own new orders refresh locally after saving; other events (paid,
		// cancelled by the cashier, expired) only matter for groups we have orders in
		if (!spgOrderGroups.has(data?.warehouse_group)) return;
		clearTimeout(spgOrdersRefreshTimer);
		spgOrdersRefreshTimer = setTimeout(refreshSpgOrders, 500);
		return;
	}
	if (spgQueueGroup && data?.warehouse_group !== spgQueueGroup) {
		return;
	}
	clearTimeout(spgQueueRefreshTimer);
	spgQueueRefreshTimer = setTimeout(refreshSpgQueue, 500);
}

watch(
	() => [canAccessShiftActions.value && shiftStore.currentShift?.name, offlineStore.isOffline],
	([shiftName, isOffline]) => {
		spgQueueGroup = null;
		spgQueueCount.value = 0;
		if (shiftName && !isOffline) refreshSpgQueue();
	},
	{ immediate: true }
);

onMounted(() => {
	window.frappe?.realtime?.on("nextend_pos_order_queue", handleSpgQueueEvent);
});

// Cadangan bila socket putus: badge Ambil Pesanan tetap segar (kasir saja, online, shift terbuka)
useQueuePolling({
	enabled: () =>
		canAccessShiftActions.value &&
		!shiftStore.isSpgMode &&
		!offlineStore.isOffline &&
		Boolean(shiftStore.currentShift?.name),
	refresh: refreshSpgQueue,
});

onUnmounted(() => {
	window.frappe?.realtime?.off("nextend_pos_order_queue", handleSpgQueueEvent);
	clearTimeout(spgQueueRefreshTimer);
	clearTimeout(spgOrdersRefreshTimer);
	clearTimeout(draftSoTimer);
});


// Resize state
let resizeState = null;
let bodyStyleSnapshot = null;

onMounted(async () => {
	loadCachedAddonCatalog();
	loadTintaUsageContext();
	loadOperationsContext();
	loadKasKecilContext();
	loadTaxStatusContext();

	// Window resize listeners (passive for better performance)
	const handleResize = () => {
		uiStore.setWindowWidth(window.innerWidth);
		updateLayoutBounds();
	};
	window.addEventListener("resize", handleResize, { passive: true });

	// Set up real-time stock update listener
	const cleanup = onStockUpdate(async (stockUpdates) => {
		// Events carry one warehouse's raw qty; the grid shows the session-wide
		// figure (Warehouse Group + other warehouses), so a sale in any session
		// warehouse just triggers a re-fetch of the affected items.
		const sessionWarehouses = await stockStore
			.ensureScope(shiftStore.profileName)
			.catch(() => new Set([shiftStore.profileWarehouse]));

		const itemCodes = [
			...new Set(
				stockUpdates
					.filter((update) => sessionWarehouses.has(update.warehouse))
					.map((update) => update.item_code)
			),
		];

		if (itemCodes.length > 0) {
			// refresh() also writes the result to the offline cache
			await stockStore.refresh(itemCodes, shiftStore.profileWarehouse);
		}
	});

	// Set up POS events listeners
	// Listen to warehouse changes from settings
	onWarehouseChanged(async ({ newWarehouse, oldWarehouse }) => {
		log.info(`Event: Warehouse changed from ${oldWarehouse} to ${newWarehouse}`);
		await handleWarehouseChanged(newWarehouse);
	});

	// Listen to pricing changes from settings
	onPricingChanged(({ changes }) => {
		log.info("Event: Pricing settings changed", changes);

		// Recalculate cart items if there are any
		if (cartStore.invoiceItems.length > 0) {
			cartStore.invoiceItems.forEach((item) => {
				cartStore.recalculateItem(item);
			});
			cartStore.rebuildIncrementalCache();

			showSuccess(__("Discount settings changed. Cart recalculated."));
		}
	});

	// Listen to stock policy changes
	onStockPolicyChanged(({ changes, requiresReload }) => {
		log.info("Event: Stock policy changed", changes);

		if (changes.allow_negative_stock) {
			const isNowAllowed = changes.allow_negative_stock.new;

			const message = isNowAllowed
				? __("Negative stock sales are now allowed")
				: __("Negative stock sales are now restricted");

			showSuccess(message);
		}
	});

	// Listen to sales operations changes
	onSalesOperationsChanged(({ changes }) => {
		log.info("Event: Sales operations settings changed", changes);

		// Reload settings in the store to get fresh values
		posSettingsStore.reloadSettings();

		// Show notification for specific important changes
		const changeLabels = {
			allow_credit_sale: __("Credit Sale"),
			allow_return: __("Returns"),
			allow_write_off_change: __("Write Off Change"),
			allow_partial_payment: __("Partial Payment"),
			silent_print: __("Silent Print"),
		};

		const changedSettings = Object.keys(changes)
			.map((key) => changeLabels[key])
			.filter(Boolean)
			.join(", ");

		if (changedSettings) {
			showSuccess(__("{0} settings applied immediately", [changedSettings]));
		}
	});

	// Listen to general settings changes (catch-all for any setting change)
	onSettingsChanged(async ({ changes }) => {
		log.info("Event: Settings changed", changes);

		// Reload settings to ensure all computed properties are fresh
		await posSettingsStore.reloadSettings();

		// Reconfigure session lock in case security settings changed
		configureSessionLock({
			enabled: posSettingsStore.enableSessionLock,
			timeoutMinutes: posSettingsStore.sessionLockTimeout,
		});
	});

	// QZ Tray lifecycle — lazy connect when silent print is enabled
	watch(
		() => posSettingsStore.silentPrint,
		async (enabled) => {
			if (enabled) {
				await qzConnect();
			} else {
				await qzDisconnect();
			}
		},
		{ immediate: true }
	);

	// Store cleanup function for unmount
	onUnmounted(() => {
		cleanup();
		stopActivityTracking();
		qzDisconnect();
	});

	try {
		// Start timers for current time and shift duration
		shiftStore.startTimers();

		// Skip heavy initialization if already completed for this profile+shift
		// (e.g., remount from translationVersion change). Pinia stores are
		// singletons — their state survives component remounts.
		// We include the shift name in the key so that a different user's shift
		// (even on the same POS Profile) correctly triggers re-initialization.
		const currentInitKey = `${shiftStore.profileName}::${shiftStore.currentShift?.name}`;
		if (_initializedKey && _initializedKey === currentInitKey) {
			log.debug("Skipping init — already initialized (remount)");
			startActivityTracking();
			updateLayoutBounds();
			return;
		}

		// If another mount is already running init, wait for it instead of duplicating
		if (_posInitPromise) {
			log.debug("Init already in progress, waiting...");
			try {
				await _posInitPromise;
			} catch {
				// Original caller handles errors; this mount just waits
			}
			if (_initializedKey) startActivityTracking();
			else if (!shiftStore.hasOpenShift) askForShift();
			updateLayoutBounds();
			return;
		}

		_posInitPromise = initPOS();
		await _posInitPromise;
		_posInitPromise = null;

		// Start session lock tracking only after POS is fully ready
		if (_initializedKey) startActivityTracking();

		updateLayoutBounds();
	} catch (error) {
		_posInitPromise = null;
		log.error("Error checking shift:", error);
	} finally {
		uiStore.setLoading(false);
		bukaDariAlamat();
	}

	function askForShift() {
		if (!shiftStore.isSpgMode) {
			uiStore.showOpenShiftDialog = true;
			return;
		}
		// Kepala Toko on a phone starts at Beranda; the cashier is picked when making an order.
		if (mobileRole.value !== "kt") showSpgShiftDialog.value = true;
	}

	async function initPOS() {
		const hasShift = await shiftStore.checkShift();

		if (!hasShift) {
			askForShift();
			return;
		}

		if (!shiftStore.currentProfile) return;

		cartStore.posProfile = shiftStore.profileName;
		cartStore.posOpeningShift = shiftStore.currentShift?.name;

		// Set warehouse context early (synchronous, no API call)
		if (shiftStore.profileWarehouse) {
			stockStore.setWarehouse(shiftStore.profileWarehouse);
		}

		// Fire independent operations in parallel while settings load.
		// Settings must complete before tax rules, but the rest are independent.
		const settingsPromise = posSettingsStore.loadSettings(shiftStore.profileName);

		const backgroundOps = Promise.allSettled([
			cartStore.setDefaultCustomer(),
			offlineStore.isOffline
				? offlineStore.checkOfflineCacheAvailability()
				: offlineStore.preloadDataForOffline(shiftStore.currentProfile),
			draftsStore.updateDraftsCount(),
		]);

		// Wait for settings (required for tax rules) + all background ops
		const [settingsResult] = await Promise.allSettled([settingsPromise, backgroundOps]);

		if (settingsResult.status === "rejected") {
			log.error("Failed to load POS settings:", settingsResult.reason);
			return;
		}

		log.info("POS Settings loaded:", {
			allowPartialPayment: posSettingsStore.allowPartialPayment,
		});

		// Configure session lock from settings
		configureSessionLock({
			enabled: posSettingsStore.enableSessionLock,
			timeoutMinutes: posSettingsStore.sessionLockTimeout,
		});

		// Load tax rules of every company the session bills
		await cartStore.loadTaxRules(shiftStore.profileName);

		_initializedKey = `${shiftStore.profileName}::${shiftStore.currentShift?.name}`;
	}
});

watch(
	() => shiftStore.hasOpenShift,
	(value) => {
		if (value && typeof window !== "undefined") {
			updateLayoutBounds();
			return;
		}

		uiStore.showDraftDialog = false;
		uiStore.showHistoryDialog = false;
	}
);

// Watch for structural cart changes to re-validate applied offers.
// Qty / item / warehouse / list price only — not offer/coupon discounts.
watch(
	() => computeCartHash(),
	(newHash) => {
		// Only proceed if there are applied offers
		if (cartStore.appliedOffers.length === 0) {
			return;
		}

		// Skip if cart content hasn't actually changed
		if (newHash === previousCartHash) {
			return;
		}

		previousCartHash = newHash;

		// Clear existing timer to prevent multiple API calls
		if (offerReapplyTimer.value) {
			clearTimeout(offerReapplyTimer.value);
		}

		// Set new timer - reapply offers after 500ms of no changes
		offerReapplyTimer.value = setTimeout(async () => {
			await cartStore.reapplyOffer(shiftStore.currentProfile);
		}, 500);
	}
);

// Watch for customer changes - customer affects which offers are applicable
watch(
	() => cartStore.customer,
	(newCustomer, oldCustomer) => {
		const newCustomerName = newCustomer?.name || newCustomer;
		const oldCustomerName = oldCustomer?.name || oldCustomer;

		// Only reapply if customer actually changed (SPG order prices are locked)
		if (newCustomerName !== oldCustomerName && !cartStore.posOrder) {
			// Clear existing timer
			if (offerReapplyTimer.value) {
				clearTimeout(offerReapplyTimer.value);
			}

			// Reapply offers immediately when customer changes
			// This will discover newly eligible offers even if cart has no current offers
			offerReapplyTimer.value = setTimeout(async () => {
				await cartStore.reapplyOffer(shiftStore.currentProfile);
			}, 300);
		}
	},
	{ deep: true }
);

// Watch for applied offers changes - handle when offers are added/removed
watch(
	() => cartStore.appliedOffers.length,
	() => {
		// When offers are added or removed, update the cart hash to reflect new state
		if (cartStore.invoiceItems.length > 0) {
			previousCartHash = computeCartHash();
		}
	}
);

// ============================================================================
// PERIODIC STOCK SYNC - Setup when items are loaded
// ============================================================================

// Track if periodic sync has been initialized
let periodicSyncConfigured = false;
let lastSyncWarehouse = null;
let lastSyncItemSignature = "";

// Watch for items to be loaded or changed, then configure periodic stock sync
watch(
	() => {
		const items = itemStore.allItems;
		const warehouse = shiftStore.profileWarehouse;
		const count = items.length;

		// Create signature from item codes to detect catalog changes even with same count
		const signature =
			count > 0
				? `${items[0]?.item_code || ""}-${items[Math.floor(count / 2)]?.item_code || ""}-${
						items[count - 1]?.item_code || ""
				  }`
				: "";

		return { count, warehouse, signature };
	},
	async ({ count, warehouse, signature }, oldValue) => {
		// Only proceed if we have a warehouse and items are loaded
		if (!warehouse || count === 0) return;

		const warehouseChanged = warehouse !== lastSyncWarehouse;
		const itemsChanged = signature !== lastSyncItemSignature;

		// Initial configuration when items first load
		if (!periodicSyncConfigured && count > 0) {
			log.info(`Items loaded (${count}), configuring periodic stock sync`);
			await setupPeriodicStockSync(warehouse);
			periodicSyncConfigured = true;
			lastSyncWarehouse = warehouse;
			lastSyncItemSignature = signature;
		}
		// Update configuration when warehouse changes or items change (including replacements)
		else if (periodicSyncConfigured && (warehouseChanged || itemsChanged)) {
			if (warehouseChanged) {
				log.info(
					`Warehouse changed (${lastSyncWarehouse} → ${warehouse}), updating periodic stock sync`
				);
			} else {
				log.info(
					`Items changed (catalog replacement or new items), updating periodic stock sync`
				);
			}
			await updatePeriodicStockSyncItems(warehouse);
			lastSyncWarehouse = warehouse;
			lastSyncItemSignature = signature;
		}
	}
);

onUnmounted(() => {
	window.removeEventListener("resize", () => {
		uiStore.setWindowWidth(window.innerWidth);
		updateLayoutBounds();
	});
	stopResize();

	// Stop periodic stock sync on unmount
	offlineWorker.stopStockSync().catch(() => {});
});

// ============================================================================
// PERIODIC STOCK SYNC
// ============================================================================

/**
 * Setup and start periodic stock sync from worker (called when items first load)
 */
async function setupPeriodicStockSync(warehouse) {
	try {
		// Check if user has enabled stock sync in settings
		let syncEnabled = false;
		let syncIntervalMs = 60000; // Default 60 seconds

		try {
			const savedSettings = localStorage.getItem("pos_stock_sync_settings");
			if (savedSettings) {
				const parsed = JSON.parse(savedSettings);
				syncEnabled = parsed.enabled ?? false;
				syncIntervalMs = (parsed.intervalSeconds ?? 60) * 1000;
			}
		} catch (error) {
			log.error("Failed to load stock sync settings:", error);
		}

		// Get all currently loaded item codes from the item store
		const itemCodes = itemStore.allItems.map((item) => item.item_code);

		// Configure stock sync with warehouse and items
		const config = await offlineWorker.configureStockSync({
			warehouse,
			posProfile: shiftStore.profileName,
			itemCodes,
			intervalMs: syncIntervalMs,
		});

		log.info("Periodic stock sync configured:", config);

		// Only start sync if user has enabled it
		if (syncEnabled) {
			const result = await offlineWorker.startStockSync();
			log.success("Periodic stock sync started:", result.status);
			isStockSyncActive.value = true;
		} else {
			log.info("Stock sync is disabled in settings (not starting)");
			isStockSyncActive.value = false;
		}

		// Listen for stock sync completion events (regardless of enabled state)
		window.addEventListener("stockSyncComplete", handleStockSyncComplete);
		window.addEventListener("stockSyncError", handleStockSyncError);

		// Poll stock sync status every 10 seconds to update the indicator
		const statusPollInterval = setInterval(async () => {
			try {
				const status = await offlineWorker.getStockSyncStatus();
				isStockSyncActive.value = status.enabled;
			} catch (error) {
				// Ignore errors
			}
		}, 10000);

		// Cleanup on unmount
		onUnmounted(() => {
			clearInterval(statusPollInterval);
		});
	} catch (error) {
		log.error("Failed to setup periodic stock sync:", error);
	}
}

/**
 * Handle stock sync completion from worker
 */
async function handleStockSyncComplete(event) {
	const { updated, total, duration } = event.detail;

	log.success(`Background stock sync: ${updated}/${total} items updated in ${duration}ms`);

	// The worker has already updated IndexedDB
	// Now we need to refresh the Pinia stock store from IndexedDB or server
	if (updated > 0) {
		// Trigger a refresh of displayed stock
		// Note: refresh() now preserves reservations internally
		try {
			await stockStore.refresh(null, shiftStore.profileWarehouse);
		} catch (err) {
			log.error("Failed to refresh stock after background sync:", err);
		}

		// Refresh cache stats to update the "Last Sync" timestamp in the tooltip
		try {
			const stats = await offlineWorker.getCacheStats();
			itemStore.cacheStats = stats;
		} catch (error) {
			log.error("Failed to refresh cache stats:", error);
		}
	}
}

/**
 * Handle stock sync errors from worker
 */
function handleStockSyncError(event) {
	const { message } = event.detail;
	log.warn("Background stock sync error:", message);
}

/**
 * Update periodic stock sync with newly loaded items
 * Called when more items are loaded dynamically (pagination, background cache)
 */
async function updatePeriodicStockSyncItems(warehouse) {
	try {
		// Get all currently loaded item codes
		const itemCodes = itemStore.allItems.map((item) => item.item_code);

		// Reconfigure worker with updated item list
		await offlineWorker.configureStockSync({
			warehouse,
			itemCodes,
			// Keep existing interval setting
		});

		log.info(`Updated periodic stock sync with ${itemCodes.length} items`);
	} catch (error) {
		log.error("Failed to update periodic stock sync items:", error);
	}
}

// Cleanup event listeners on unmount
onUnmounted(() => {
	window.removeEventListener("stockSyncComplete", handleStockSyncComplete);
	window.removeEventListener("stockSyncError", handleStockSyncError);
});

// Handlers
// Profile the POS was last initialised for. Was assigned without a declaration (ReferenceError
// in strict mode, aborting handleShiftOpened before session-lock tracking started).
let _initializedProfile = null;

async function handleShiftOpened() {
	uiStore.showOpenShiftDialog = false;
	if (!shiftStore.currentProfile) return;

	cartStore.posProfile = shiftStore.profileName;
	cartStore.posOpeningShift = shiftStore.currentShift?.name;

	// Set warehouse context early (synchronous, no API call)
	if (shiftStore.profileWarehouse) {
		stockStore.setWarehouse(shiftStore.profileWarehouse);
	}

	// Mirror initPOS: fire independent operations in parallel while settings load
	const settingsPromise = posSettingsStore.loadSettings(shiftStore.profileName);

	const backgroundOps = Promise.allSettled([
		// A cart kept across a shift change keeps its customer.
		cartStore.invoiceItems.length ? null : cartStore.setDefaultCustomer(),
		offlineStore.isOffline
			? offlineStore.checkOfflineCacheAvailability()
			: offlineStore.preloadDataForOffline(shiftStore.currentProfile),
		draftsStore.updateDraftsCount(),
	]);

	// Wait for settings (required for tax rules) + all background ops
	const [settingsResult] = await Promise.allSettled([settingsPromise, backgroundOps]);

	if (settingsResult.status === "rejected") {
		log.error("Failed to load POS settings:", settingsResult.reason);
		return;
	}

	// Configure session lock from settings
	configureSessionLock({
		enabled: posSettingsStore.enableSessionLock,
		timeoutMinutes: posSettingsStore.sessionLockTimeout,
	});

	// Load tax rules of every company the session bills
	await cartStore.loadTaxRules(shiftStore.profileName);

	_initializedProfile = shiftStore.profileName;

	// Start session lock tracking now that a shift is open and POS is ready
	startActivityTracking();
	showSuccess(__("You can now start making sales"));
}

// Kepala Toko / Wakil: close the cashier shift they still hold from before order mode
const menutupShiftLama = ref(null);
function tutupShiftLama() {
	menutupShiftLama.value = shiftStore.shiftLama;
	uiStore.showCloseShiftDialog = true;
}

async function handleShiftClosed() {
	uiStore.showCloseShiftDialog = false;
	showSuccess(__("Shift closed successfully"));

	if (menutupShiftLama.value) {
		// Back to order mode: they do not open a cashier shift again
		menutupShiftLama.value = null;
		await shiftStore.checkShift();
		return;
	}

	// Check if logout should happen after closing shift
	if (logoutAfterClose.value) {
		logoutAfterClose.value = false;
		_initializedKey = null;
		await cleanupUserSession();
		session.logout.submit();
	} else {
		setTimeout(() => {
			uiStore.showOpenShiftDialog = true;
		}, 500);
	}
}

/**
 * Add to cart and point the row at one session warehouse. The cart keeps one
 * row per item + UOM + warehouse picked by hand (`manual`), so two picks are two
 * rows; a click on the session warehouse is no pick. A row is spread over the
 * branch warehouses on submit (saleSplit.js preview, split_invoice.py decides);
 * without a pick `warehouse` is just the tier rule's choice for the new total.
 */
function addItemToSessionWarehouse(item, qty, autoAdd, warehouse = null, manual = false) {
	const factor = Number(item.conversion_factor) || 1;
	const uom = item.uom || item.stock_uom;
	const picked = manual && warehouse !== shiftStore.profileWarehouse;
	const target =
		warehouse ||
		pickSessionWarehouse(
			Object.entries(item.stock_by_warehouse || {}).map(([name, stockQty]) => ({
				warehouse: name,
				stock_qty: stockQty,
			})),
			cartStockQty(cartStore.invoiceItems, item.item_code) + qty * factor
		) ||
		item.warehouse;

	// A hand-picked warehouse outside the branch: what it lacks comes from the
	// branch, so validate against branch + outside stock (the dialog already
	// warned against what both can supply)
	const isOutside = target && !(target in (item.stock_by_warehouse || {}));
	const stockItem = isOutside
		? { ...item, actual_qty: (item.actual_qty || 0) + (item.outside_qty || 0) }
		: item;

	const row = cartStore.addItem(
		{ ...stockItem, warehouse: target, warehouse_manual: picked },
		qty,
		autoAdd,
		shiftStore.currentProfile
	);

	// null: the cashier is asked "same colour or another" first (the dialog adds it)
	// The row it went to has the same pick, so its picked warehouse stays
	if (row && target) row.warehouse = target;
}

function handleItemSelected(item, autoAdd = false) {
	if (cartStore.posOrder) {
		showWarning(
			__("Keranjang berisi pesanan SPG {0} - item tidak bisa ditambah", [cartStore.posOrderCode])
		);
		return;
	}
	// SPG scan of an item only another branch has: the dialog below lets them pick the warehouse
	const pickWarehouse =
		autoAdd &&
		Number(item.outside_qty) > 0 &&
		cartStore.supplyProblem(item, { qty: item.resolved_qty || 1 });
	// Auto-add mode
	if (autoAdd && !pickWarehouse) {
		try {
			// Check if item has resolved barcode data (weighted/priced)
			if (item.resolved_qty && item.resolved_barcode_type) {
				// Get the unit price for the resolved UOM from uom_prices, or fall back to item rate
				const resolvedUom = item.resolved_uom || item.uom;
				const unitRate = item.uom_prices?.[resolvedUom] || item.rate;

				const resolvedItem = {
					...item,
					uom: resolvedUom,
					rate: unitRate,
					price_list_rate: unitRate,
					is_resolved_barcode: true, // Mark as readonly
				};
				addItemToSessionWarehouse(resolvedItem, item.resolved_qty, true);
			} else {
				addItemToSessionWarehouse(item, 1, true);
			}
		} catch (error) {
			uiStore.showError(
				__("Insufficient Stock"),
				error.message,
				__("Item: {0}", [item.item_code])
			);
		}
		return;
	}

	// The list itself refuses an item an SPG cannot sell (ItemsSelector); the cart
	// blocks payment or saving when the quantity goes beyond the stock

	// Check for variants
	if (item.has_variants) {
		cartStore.setPendingItem(item, 1, "variant");
		uiStore.showItemSelectionDialog = true;
		return;
	}

	// Check for UOMs - or several session warehouses to pick from (same dialog)
	if ((item.item_uoms && item.item_uoms.length > 0) || hasWarehouseChoice(item)) {
		cartStore.setPendingItem(item, 1, "uom");
		uiStore.showItemSelectionDialog = true;
		return;
	}

	// Check for batch/serial
	if (item.has_batch_no || item.has_serial_no) {
		cartStore.setPendingItem(item, 1);
		uiStore.showBatchSerialDialog = true;
		return;
	}

	// Add to cart
	try {
		cartStore.addItem(item, 1, false, shiftStore.currentProfile);
	} catch (error) {
		uiStore.showError(
			__("Insufficient Stock"),
			error.message,
			__("Item: {0}", [item.item_code])
		);
	}
}

function handleAdditionalDiscountUpdate(discountAmount) {
	// Update the additional discount value in the cart store
	cartStore.additionalDiscount = discountAmount;

	// Rebuild the cache to recalculate totals
	cartStore.rebuildIncrementalCache();
}

function handleCustomerSelected(selectedCustomer) {
	if (selectedCustomer) {
		cartStore.setCustomer(selectedCustomer);
		uiStore.showCustomerDialog = false;
		showSuccess(__("{0} selected", [selectedCustomer.customer_name]));

		if (pendingPaymentAfterCustomer.value) {
			pendingPaymentAfterCustomer.value = false;
			uiStore.showPaymentDialog = true;
		}
	} else {
		cartStore.setCustomer(null);
	}
}

function handleCreateCustomer(searchValue) {
	editCustomer.value = null; // Clear edit mode
	uiStore.setInitialCustomerName(searchValue || "");
	uiStore.showCreateCustomerDialog = true;
}

function handleEditCustomer(customer) {
	if (customer?.name === shiftStore.profileCustomer) {
		showWarning(__("Customer Umum tidak bisa diedit dari POS. Hubungi admin untuk mengubahnya melalui master Customer."));
		return;
	}
	editCustomer.value = customer; // Set customer for edit mode
	uiStore.setInitialCustomerName("");
	uiStore.showCreateCustomerDialog = true;
}

async function handleProceedToPayment() {
	if (cartStore.isEmpty) {
		showWarning(__("Please add items to cart before proceeding to payment"));
		return;
	}

	if (shiftStore.isSpgMode) {
		// The Kepala Toko's dialog opens offline too: its button says why it is off
		if (offlineStore.isOffline && !shiftStore.isKepalaToko) {
			showWarning(__("Pesanan hanya bisa disimpan saat online"));
			return;
		}
		// Dikirim or taken along is asked before the order is saved
		showSpgSaveDialog.value = true;
		return;
	}
	if (cartStore.shortReason) {
		showWarning(cartStore.shortReason);
		return;
	}
	if (cartStore.posOrderApprovalState) {
		if (offlineStore.isOffline) {
			showWarning(__("Sambungkan POS ke internet untuk memeriksa pesanan sebelum pembayaran"));
			return;
		}
		try {
			const order = await call("nextend.pos_order.get_order", { name: cartStore.posOrderCode });
			if (order?.status !== "Pending") {
				showError(__("Pesanan {0} sudah tidak tersedia di kasir", [cartStore.posOrderCode]));
				return;
			}
		} catch (error) {
			showError(error?.messages?.[0] || error?.message || __("Gagal memeriksa pesanan"));
			return;
		}
	}

	const customerValue = cartStore.customer?.name || cartStore.customer;
	if (!customerValue && !shiftStore.profileCustomer) {
		showWarning(__("Please select a customer before proceeding"));
		uiStore.showCustomerDialog = true;
		pendingPaymentAfterCustomer.value = true;
		return;
	}

	try {
		const changed = await cartStore.revalidateOffers();
		if (changed) {
			showWarning(__("Offers were updated. please review the total before taking payment"));
		}
	} catch (error) {
		console.error("Failed to revalidate offers before payment:", error);
	}

	if (!cartStore.posOrderApprovalState) cartStore.dropOutOfStockFreeItems();
	if (cartStore.isEmpty) {
		showWarning(__("Please add items to cart before proceeding to payment"));
		return;
	}

	uiStore.showPaymentDialog = true;
}

/**
 * Cashier: an SPG order slip was scanned (QR) or its number typed. Online the
 * order is fetched to make sure it is still Pending; offline the QR itself
 * carries the order. Its rows land in the cart read-only (see loadPosOrder).
 */
async function handlePosOrderScanned(code) {
	if (shiftStore.isSpgMode) {
		showWarning(__("Pesanan SPG dibayar di kasir"));
		return;
	}
	if (cartStore.posOrderCode === code.name) return;
	if (!cartStore.isEmpty) {
		showWarning(
			__("Selesaikan atau kosongkan keranjang sebelum memuat pesanan {0}", [code.name])
		);
		return;
	}

	let order = null;
	if (!offlineStore.isOffline) {
		try {
			order = await call("nextend.pos_order.get_order", { name: code.name });
		} catch (error) {
			showError(error?.messages?.[0] || error?.message || __("Pesanan tidak ditemukan"));
			return;
		}
		if (order && order.status !== "Pending") {
			showError(__("Pesanan {0} sudah {1}", [order.kode || order.name, __(order.status)]));
			return;
		}
	}
	if (!order) {
		if (code.payload?.a) {
			showWarning(__("Sambungkan POS ke internet untuk memeriksa pesanan ini"));
			return;
		}
		if (!code.payload) {
			showWarning(
				__("Pesanan SPG hanya bisa dimuat saat online. Sambungkan POS ke internet lalu scan lagi.")
			);
			return;
		}
		order = orderFromQrPayload(code.payload);
		await fillOrderItemNamesFromCache(order);
	}

	const mismatch = cartStore.loadPosOrder(order);
	if (mismatch) {
		showError(mismatch);
		return;
	}
	if (order.customer) {
		cartStore.setCustomer({ name: order.customer, customer_name: order.customer });
	}
	previousCartHash = computeCartHash();
	showSuccess(__("Pesanan {0} dimuat", [order.kode || order.name]));
}

/**
 * SPG: change an own Pending order. The cashier cannot edit SPG orders, so the
 * order is cancelled (stock lock released, its slip/QR no longer valid) and
 * its items go back into the cart; saving makes a new order with a new slip.
 */
async function handleEditSpgOrder(name) {
	if (offlineStore.isOffline) {
		showWarning(__("Pesanan hanya bisa diubah saat online"));
		return;
	}
	if (!cartStore.isEmpty) {
		showWarning(__("Simpan atau kosongkan keranjang sebelum mengubah pesanan {0}", [name]));
		return;
	}
	const editWarning = __(
		"Pesanan {0} akan dibatalkan dan isinya dimuat ke keranjang. Struk lamanya tidak berlaku lagi - simpan ulang untuk membuat pesanan baru dan cetak struk baru. Lanjutkan?",
		[name]
	);
	if (!(await confirmAction({ title: __("Ubah pesanan {0}?", [name]), message: editWarning }, editWarning))) {
		return;
	}

	try {
		const order = await call("nextend.pos_order.get_order", { name });
		if (order.status !== "Pending") {
			showError(__("Pesanan {0} sudah {1}", [order.name, __(order.status)]));
			refreshSpgOrders();
			return;
		}
		// Checked before the order is cancelled: a cart that differs keeps the order
		const mismatch = cartStore.checkPosOrder(order, { editable: true });
		if (mismatch) {
			showError(mismatch);
			return;
		}
		await call("nextend.pos_order.cancel_order", { name });
		// The order's locked stock is free again: the cart is judged on fresh figures
		await refreshStockOf(order.items);

		cartStore.loadPosOrder(order, { editable: true });
		if (order.customer) {
			cartStore.setCustomer({ name: order.customer, customer_name: order.customer });
		}
		previousCartHash = computeCartHash();
		showSpgOrdersDialog.value = false;
		refreshSpgOrders();
		showSuccess(__("Pesanan {0} dibatalkan, silakan ubah lalu simpan ulang", [name]));
	} catch (error) {
		showError(error?.messages?.[0] || error?.message || __("Gagal membuka pesanan"));
	}
}

/** Cashier picked an order from the SPG queue - same path as a scanned slip. */
async function handleLoadQueueOrder(name) {
	await handlePosOrderScanned({ name });
	if (cartStore.posOrderCode === name) {
		showSpgQueueDialog.value = false;
	}
}

// Dialogs are not stacked: the queue closes while the camera is open
function openOrderCameraFromQueue() {
	showSpgQueueDialog.value = false;
	showOrderCameraDialog.value = true;
}

async function fillOrderItemNamesFromCache(order) {
	for (const row of order.items) {
		// Gelondongan rows are named after their group - nothing to look up.
		if (row.addon_parent_key && !row.addon_item) continue;
		const code = row.addon_item || row.item_code;
		try {
			const cached = await offlineWorker.searchCachedItems(code, 5);
			const match = cached?.find((i) => i.item_code === code);
			if (match) {
				row.item_name = match.item_name;
				row.stock_uom = match.stock_uom;
			}
		} catch {
			// Name is cosmetic - the item code is shown instead
		}
	}
}

function refreshStockOf(rows) {
	const codes = [...new Set(rows.map((row) => row.item_code).filter(Boolean))];
	return stockStore.refresh(codes, shiftStore.profileWarehouse);
}

/**
 * SPG: save the cart as an order for the cashier. `delivery` holds the POS
 * Order delivery fields chosen in SpgSaveOrderDialog.
 */
async function handleSaveSpgOrder(delivery = {}) {
	if (savingSpgOrder.value) return;
	const route = saveRoute({
		kepalaToko: shiftStore.isKepalaToko,
		route: cartStore.ktRoute,
		delivery,
	});
	if (route === "so") return saveDraftSalesOrder(delivery);
	if (route !== "pesanan") {
		showWarning(
			route === "campuran"
				? cartStore.shortReason
				: __("Stok berubah. Periksa lagi langkahnya, lalu simpan.")
		);
		return;
	}
	if (offlineStore.isOffline) {
		showWarning(__("Pesanan hanya bisa disimpan saat online"));
		return;
	}

	cartStore.dropOutOfStockFreeItems();
	if (cartStore.isEmpty) {
		showSpgSaveDialog.value = false;
		return;
	}

	const customer = cartStore.customer?.name || cartStore.customer;
	const faktur = spgFakturAvailable.value ? currentSpgFaktur.value : null;
	const items = cartStore.formatItemsForSubmission(cartStore.invoiceItems).map((row) => ({
		...row,
		addon_item: row.custom_addon_item,
		addon_group: row.custom_addon_group,
		addon_key: row.custom_addon_key,
		addon_parent_key: row.custom_addon_parent_key,
		keterangan: row.custom_keterangan,
		alasan_cabang_lain: row.custom_alasan_cabang_lain,
		hpp_tinta: row.custom_hpp_tinta,
		tinting_job: row.custom_tinting_job,
		tanpa_tinta: row.custom_tanpa_tinta,
	}));

	savingSpgOrder.value = true;
	// Opened before awaiting the server, or the browser blocks it as a popup
	// Phone: no slip - the order QR is shown in "Pesanan Saya"
	const printWindow = mobileRole.value ? null : openSpgOrderSlipWindow();
	try {
		const order = await call("nextend.pos_order.create_order", {
			order: JSON.stringify({
				pos_opening_shift: shiftStore.currentShift?.name,
				customer: customer && customer !== shiftStore.profileCustomer ? customer : null,
				discount_amount: cartStore.additionalDiscount || 0,
				coupon_code:
					cartStore.appliedCoupon?.code || cartStore.appliedCoupon?.name || null,
				...delivery,
				...(faktur ? { minta_faktur: 1, data_faktur: faktur.changes } : {}),
				items,
				expected_allocation: cartStore.getExpectedAllocation(),
			}),
		});

		showSpgSaveDialog.value = false;
		cartStore.clearCart();
		previousCartHash = "";
		await cartStore.setDefaultCustomer();
		if (order.approval_status === "Pending") {
			showSuccess(__("Pesanan {0} diajukan untuk persetujuan", [order.kode || order.name]));
		} else {
			showSuccess(__("Pesanan {0} tersimpan", [order.kode || order.name]));
		}
		haptic(20);
		refreshSpgOrders();

		if (mobileRole.value) {
			lastSavedSpgOrder.value = order;
			ktSegment.value = "pesanan";
			uiStore.setMobileTab("items");
			mobileTab.value = "pesanan";
			return;
		}
		if (!order.qr_svg) {
			printWindow?.close();
			showSpgOrdersDialog.value = true;
			return;
		}
		try {
			printSpgOrderSlip(order, shiftStore.profileCurrency, printWindow);
		} catch (error) {
			showError(error.message);
		}
	} catch (error) {
		printWindow?.close();
		showError(serverMessage(error, __("Gagal menyimpan pesanan")));
		refreshStockOf(cartStore.invoiceItems);
	} finally {
		savingSpgOrder.value = false;
	}
}

/** Kepala Toko: the cart becomes a draft Sales Order per company, paid later at the cashier. */
async function saveDraftSalesOrder(delivery) {
	if (offlineStore.isOffline) {
		showWarning(__("Sambungkan POS ke internet untuk membuat Sales Order."));
		return;
	}
	if (cartStore.isEmpty) {
		showSpgSaveDialog.value = false;
		return;
	}

	savingSpgOrder.value = true;
	try {
		const result = await call(`${DRAFT_SO}.buat_draft`, {
			pos_profile: cartStore.posProfile,
			invoice: JSON.stringify(
				draftInvoice({
					cart: cartStore,
					posProfile: cartStore.posProfile,
					customer: delivery.customer,
					delivery,
				})
			),
		});

		showSpgSaveDialog.value = false;
		cartStore.clearCart();
		previousCartHash = "";
		await cartStore.setDefaultCustomer();
		const message = serverMessage({ message: result.message });
		if (result.approval_status) showWarning(message);
		else showSuccess(message);
		haptic(20);
		draftSoChanged();
		refreshSpgOrders();
		ktSegment.value = "so";
		if (mobileRole.value) {
			uiStore.setMobileTab("items");
			mobileTab.value = "pesanan";
		} else {
			showDraftSoDialog.value = true;
		}
	} catch (error) {
		showError(serverMessage(error, __("Gagal menyimpan Sales Order")));
		refreshStockOf(cartStore.invoiceItems);
	} finally {
		savingSpgOrder.value = false;
	}
}

async function handleDeleteFailedInvoice() {
	if (!uiStore.errorRetryActionData?.failedInvoiceId) return;

	const invoiceId = uiStore.errorRetryActionData.failedInvoiceId;
	uiStore.clearError();

	try {
		await offlineStore.deleteOfflineInvoice(invoiceId);
	} catch (error) {
		// Error is handled in the store
	}
}

async function handleErrorRetry() {
	uiStore.clearError();
	if (uiStore.errorRetryAction === "payment") {
		setTimeout(() => {
			uiStore.showPaymentDialog = true;
		}, 300);
	} else if (uiStore.errorRetryAction === "sync") {
		await offlineStore.loadPendingInvoices();
		setTimeout(() => {
			handleSyncClick();
		}, 300);
	}
}

async function handlePaymentCompleted(paymentData) {
	try {
		if (offlineStore.isOffline && paymentData.payments?.some((payment) => payment.is_customer_credit)) {
			showWarning(__("Sambungkan POS ke internet untuk memakai saldo kredit pelanggan"));
			return;
		}
		if (cartStore.posOrderApprovalState && offlineStore.isOffline) {
			showWarning(__("Sambungkan POS ke internet untuk menyelesaikan pembayaran pesanan ini"));
			return;
		}
		const customerValue = cartStore.customer?.name || cartStore.customer;
		if (!customerValue && !shiftStore.profileCustomer) {
			showWarning(__("Please select a customer before proceeding"));
			uiStore.showPaymentDialog = false;
			uiStore.showCustomerDialog = true;
			return;
		}

		cartStore.payments = [];
		if (paymentData.payments && Array.isArray(paymentData.payments)) {
			paymentData.payments.forEach((p) => {
				cartStore.payments.push({
					...p,
					mode_of_payment: p.mode_of_payment,
					amount: p.amount,
					type: p.type,
				});
			});
		}

		// Store sales team data if provided
		if (paymentData.sales_team && Array.isArray(paymentData.sales_team)) {
			cartStore.salesTeam = paymentData.sales_team;
		} else {
			cartStore.salesTeam = [];
		}

		// nextend Pengiriman: Dikirim / Bayar di Tempat chosen in the payment dialog
		cartStore.delivery = paymentData.delivery || null;
		// nextend Treasury: sender/date/reference/proof of a transfer payment
		cartStore.transfer = paymentData.transfer || null;
		// nextend Faktur Pajak: the customer asked for a tax invoice (PT notas only)
		cartStore.faktur = paymentData.faktur || null;

		// Set delivery date for Sales Orders
		if (paymentData.delivery_date) {
			cartStore.setDeliveryDate(paymentData.delivery_date);
		}

		// Set write-off amount if provided
		if (paymentData.write_off_amount && paymentData.write_off_amount > 0) {
			cartStore.setWriteOffAmount(paymentData.write_off_amount);
		}

		// Delete draft if it exists (since we're submitting/saving invoice)
		const draftIdToDelete = cartStore.currentDraftId;

		if (offlineStore.isOffline) {
			// Use the same item transformation as online flow for consistency
			// This ensures rate, discount_percentage, discount_amount, and pricing_rules
			// are all correctly formatted for ERPNext
			const preparedItems = cartStore.formatItemsForSubmission(cartStore.invoiceItems);

			const invoiceData = {
				pos_profile: cartStore.posProfile,
				posa_pos_opening_shift: cartStore.posOpeningShift,
				company: shiftStore.profileCompany,
				customer: customerValue || shiftStore.profileCustomer,
				items: preparedItems,
				payments: JSON.parse(JSON.stringify(cartStore.payments)),
				sales_team: JSON.parse(JSON.stringify(cartStore.salesTeam || [])),
				grand_total: cartStore.grandTotal,
				total_tax: cartStore.totalTax,
				total_discount: cartStore.totalDiscount,
				write_off_amount: paymentData.write_off_amount || 0,
				change_amount: paymentData.change_amount || 0,
				is_credit_sale: paymentData.is_credit_sale ? 1 : 0,
				receivable_account: paymentData.receivable_account || null,
				edited_from: editingOfflineContext?.originalOfflineId || null,
				...(cartStore.delivery || {}),
				...(cartStore.transfer || {}),
				...(cartStore.faktur || {}),
			};
			if (cartStore.posOrder) {
				invoiceData.custom_pos_order = cartStore.posOrder;
				invoiceData.discount_amount = cartStore.additionalDiscount || 0;
			}
			Object.assign(
				invoiceData,
				offlineOrderFields({
					targetDoctype: cartStore.targetDoctype,
					deliveryDate: paymentData.delivery_date,
					expectedAllocation: cartStore.getExpectedAllocation(),
				})
			);

			// Save to the offline queue first so we can use the worker's
			// canonical pos_offline_<uuid> id as the cache key — keeping
			// IndexedDB and sessionStorage aligned on a single identifier.
			const saveResult = await offlineStore.saveInvoiceOffline(invoiceData);
			const offlineReceiptName =
				saveResult?.offline_id || invoiceData.offline_id || `pos_offline_${Date.now()}`;

			// If this checkout was an edit of a previously-queued invoice, mark
			// the original row as superseded (keeps audit trail, excludes from sync).
			if (editingOfflineContext?.originalQueueId) {
				try {
					await offlineWorker.supersedeOfflineInvoice(
						editingOfflineContext.originalQueueId,
						offlineReceiptName
					);
				} catch (err) {
					log.error("Failed to supersede original offline invoice:", err);
				}
				editingOfflineContext = null;
			}

			const paidAmount = paymentData.paid_amount ?? cartStore.grandTotal ?? 0;
			const grandTotal = cartStore.grandTotal || 0;
			const customerLabel =
				cartStore.customer?.customer_name ||
				cartStore.customer?.name ||
				customerValue ||
				shiftStore.profileCustomer;

			const offlinePrintDoc = {
				name: offlineReceiptName,
				doctype: "Sales Invoice",
				is_offline: true,
				pos_profile: cartStore.posProfile,
				posting_date: new Date().toISOString().slice(0, 10),
				company: shiftStore.profileCompany || undefined,
				customer_name: customerLabel,
				items: preparedItems.map((item) => ({
					...item,
					quantity: item.qty ?? item.quantity,
				})),
				grand_total: grandTotal,
				total_taxes_and_charges: cartStore.totalTax,
				payments: invoiceData.payments,
				paid_amount: paidAmount,
				change_amount: paymentData.change_amount || 0,
				outstanding_amount: Math.max(0, grandTotal - paidAmount),
				status: Math.max(0, grandTotal - paidAmount) < 0.01 ? "Paid" : "Unpaid",
				docstatus: 0,
			};
			// A sale billed to several companies prints one temporary receipt per
			// company, split as previewed; the server re-checks it on sync.
			const receiptDocs = splitOfflineReceipt(offlinePrintDoc, preparedItems);
			receiptDocs.forEach((doc) => cacheOfflineReceiptPayload(doc.name, doc));
			const receiptNames = receiptDocs.map((doc) => doc.name);
			uiStore.setLastOfflinePrintDoc(receiptDocs[0]);
			uiStore.showPaymentDialog = false;
			cartStore.clearCart();
			// Reset cart hash after successful payment
			previousCartHash = "";

			// Delete draft after successful save
			if (draftIdToDelete) {
				draftsStore.deleteDraft(draftIdToDelete);
			}

			if (shiftStore.autoPrintEnabled || posSettingsStore.silentPrint) {
				try {
					await printInvoices(receiptNames, { throwOnError: true });
					showSuccess(
						__(
							"Invoice {0} saved offline and sent to printer — will sync when online",
							[receiptNames.join(" + ")]
						)
					);
				} catch (error) {
					log.error("Offline auto-print error:", error);
					uiStore.showSuccess(receiptNames, grandTotal, paymentData.paid_amount);
					showWarning(
						__(
							"Invoice {0} saved offline but print failed — open Print from the success dialog",
							[offlineReceiptName]
						)
					);
				}
			} else {
				uiStore.showSuccess(receiptNames, grandTotal, paymentData.paid_amount);
				showSuccess(__("Invoice saved offline. Will sync when online"));
			}
		} else {
			// Get item codes from cart before clearing
			const soldItemCodes = cartStore.invoiceItems.map((item) => item.item_code);

			const result = await cartStore.submitInvoice({
				isCreditSale: Boolean(paymentData.is_credit_sale),
				receivableAccount: paymentData.receivable_account || null,
			});

			// If this online checkout originated from editing a still-queued
			// offline invoice, mark the original row as superseded so the
			// background sync doesn't push it as a duplicate. We pass the
			// server invoice name as replaced_by for audit trail.
			if (result && editingOfflineContext?.originalQueueId) {
				const serverName = result.name || result.message?.name || null;
				try {
					await offlineWorker.supersedeOfflineInvoice(
						editingOfflineContext.originalQueueId,
						serverName
					);
				} catch (err) {
					log.error(
						"Failed to supersede edited offline invoice after online submit:",
						err
					);
				}
				editingOfflineContext = null;
				// Refresh pending count so the OfflineInvoicesDialog badge updates.
				await offlineStore.updatePendingCount();
			}

			// The sale is priced below the item's selling price and is parked in
			// the approval queue by nextend (see sales_approval/pos_next_bridge.py).
			// The invoice exists only as a DRAFT: no stock moved, no payment is
			// final, so this must not fall through to the success/print path.
			if (result?.requires_approval) {
				approvalInfo.value = result;
				showApprovalDialog.value = true;
				uiStore.showPaymentDialog = false;
				lepasKeranjang({ cartStore, draftsStore, draftId: draftIdToDelete });
				previousCartHash = "";
				return;
			}

			// Paid by a mode treasury must check (nextend.cek_bayar): the sale is a
			// draft until treasury accepts the money - no success dialog, no print.
			// The basket is saved server-side (a rejection is fixed by replacing the
			// payment, not the items), so the till is free for the next customer.
			if (result?.menunggu_cek) {
				uiStore.showPaymentDialog = false;
				lepasKeranjang({ cartStore, draftsStore, draftId: draftIdToDelete });
				previousCartHash = "";
				bukaCek(result);
				loadMenunggu();
				return;
			}

			if (result) {
				uiStore.clearLastOfflinePrintDoc();

				const invoiceName = result.name || result.message?.name || __("Unknown");
				// A split sale returns every invoice it created (split_invoice.py)
				const invoices = result.invoices?.length
					? result.invoices
					: [{ ...result, name: invoiceName }];
				const invoiceNames = invoices.map((invoice) => invoice.name);
				// nextend POS Terpadu returns the orders of one basket under a group code
				const successMeta = {
					doctype: result.doctype || "Sales Invoice",
					kodeGrup: result.kode_grup || "",
				};
				const docLabel =
					successMeta.doctype === "Sales Order" ? __("Sales Order") : __("Invoice");
				const invoiceTotal = invoices.reduce(
					(sum, invoice) => sum + (invoice.grand_total || invoice.total || 0),
					0
				);
				// ?? not ||: a Bayar di Tempat sale may be paid nothing at the till
				const isOrderResult = successMeta.doctype === "Sales Order";
				const paidAmount =
					(isOrderResult ? result.dibayar : null) ?? paymentData.paid_amount ?? invoiceTotal;
				successMeta.kembalian = result.kembalian ?? paymentData.change_amount;
				successMeta.pindahTunai = result.pindah_tunai;

				uiStore.showPaymentDialog = false;
				cartStore.clearCart();
				// Reset cart hash after successful payment
				previousCartHash = "";

				// Delete draft after successful submission
				if (draftIdToDelete) {
					draftsStore.deleteDraft(draftIdToDelete);
				}

				// Refresh stock - Direct API (50-200ms), no Socket.IO lag!
				await stockStore.refresh(soldItemCodes, shiftStore.profileWarehouse);

				// Refresh invoice history cache in background (non-blocking)
				loadInvoiceHistoryData().catch((err) =>
					log.debug("Background invoice cache refresh failed:", err)
				);

				if (shiftStore.autoPrintEnabled || posSettingsStore.silentPrint) {
					try {
						await printInvoices(invoiceNames, {
							throwOnError: true,
							doctype: successMeta.doctype,
						});
						showSuccess(
							__("{0} {1} created and sent to printer", [
								docLabel,
								invoiceNames.join(" + "),
							])
						);
					} catch (error) {
						log.error("Auto-print error:", error);
						uiStore.showSuccess(invoiceNames, invoiceTotal, paidAmount, successMeta);
						showWarning(
							__("{0} {1} created but print failed", [
								docLabel,
								invoiceNames.join(" + "),
							])
						);
					}
				} else {
					uiStore.showSuccess(invoiceNames, invoiceTotal, paidAmount, successMeta);
					showSuccess(
						__("{0} {1} created successfully", [docLabel, invoiceNames.join(" + ")])
					);
				}
			}
		}
	} catch (error) {
		log.error("Error submitting invoice:", error);
		uiStore.showPaymentDialog = false;

		// Checkout failed mid-edit — clear the edit context so the NEXT
		// checkout doesn't supersede the wrong row on a fresh, unrelated sale.
		editingOfflineContext = null;

		// What the cashier typed comes back when the payment is opened again
		paymentDialogRef.value?.keepEntries?.();
		// Shift ditutup (jam 12 malam): keranjang tetap, kasir langsung diminta buka shift.
		if (error?.exc_type === "ShiftSudahDitutup") {
			await shiftStore.checkShift();
			if (!shiftStore.hasOpenShift) uiStore.showOpenShiftDialog = true;
		}
		const errorContext = parseError(error, { title: __("Pembayaran belum bisa disimpan") });
		uiStore.showError(
			errorContext.title,
			errorContext.message,
			errorContext.technicalDetails || null,
			errorContext.retryable ? "payment" : null
		);

		if (errorContext.type === "error") {
			showError(errorContext.message);
		} else if (errorContext.type === "warning") {
			showWarning(errorContext.message);
		} else {
			showWarning(errorContext.message);
		}
	} finally {
		// A sale may have created a Sales Order: refresh the badge.
		loadSoAktif();
	}
}

function handleClearCart() {
	if (cartStore.isEmpty) return;
	uiStore.showClearCartDialog = true;
}

function confirmClearCart() {
	cartStore.clearCart();
	// Reset cart hash when cart is cleared
	previousCartHash = "";
	editingOfflineContext = null;
	uiStore.showClearCartDialog = false;
	showSuccess(__("All items removed from cart"));
}

async function handleOptionSelected(option) {
	if (!cartStore.pendingItem) return;

	try {
		if (option.type === "variant") {
			const variant = option.data;

			if (variant.item_uoms && variant.item_uoms.length > 0) {
				cartStore.setPendingItem(variant, cartStore.pendingItemQty, "uom");
				return;
			}

			if (variant.has_batch_no || variant.has_serial_no) {
				cartStore.setPendingItem(variant, cartStore.pendingItemQty);
				uiStore.showItemSelectionDialog = false;
				uiStore.showBatchSerialDialog = true;
			} else {
				try {
					cartStore.addItem(
						variant,
						cartStore.pendingItemQty,
						false,
						shiftStore.currentProfile
					);
					uiStore.showItemSelectionDialog = false;
					cartStore.clearPendingItem();
					showCartSuccess(__("{0} added to cart", [variant.item_name]));
				} catch (error) {
					showError(error.message);
				}
			}
		} else if (option.type === "uom") {
			const qty = option.quantity || cartStore.pendingItemQty;
			const pricing = await cartStore.resolveUomPricing(
				cartStore.pendingItem,
				option.uom,
				option.conversion_factor,
				qty
			);

			const itemToAdd = {
				...cartStore.pendingItem,
				uom: option.uom,
				conversion_factor: option.conversion_factor,
				rate: pricing.rate,
				price_list_rate: pricing.price_list_rate,
				...(option.warehouse ? { warehouse: option.warehouse } : {}),
				keterangan: option.keterangan || "",
				alasan_cabang_lain: option.alasan_cabang_lain || "",
			};

			if (itemToAdd.has_batch_no || itemToAdd.has_serial_no) {
				cartStore.setPendingItem(itemToAdd, qty);
				uiStore.showItemSelectionDialog = false;
				uiStore.showBatchSerialDialog = true;
			} else {
				try {
					addItemToSessionWarehouse(
						itemToAdd,
						qty,
						false,
						option.warehouse,
						Boolean(option.warehouse_manual)
					);
					uiStore.showItemSelectionDialog = false;
					cartStore.clearPendingItem();
					showCartSuccess(__("{0} ({1}) added to cart", [itemToAdd.item_name, option.uom]));
				} catch (error) {
					showError(error.message);
				}
			}
		}
	} catch (error) {
		log.error("Error handling option selection:", error);
		showError(__("Failed to process selection. Please try again."));
	}
}

function handleCloseShift() {
	if (!canAccessShiftActions.value) {
		return;
	}

	uiStore.showCloseShiftDialog = true;
}

function navigateToShiftHistory() {
	showShiftHistoryDialog.value = true;
}

function openDraftDialog() {
	if (!canAccessShiftActions.value) {
		return;
	}

	uiStore.showDraftDialog = true;
}

// Cashier: the card next to Sales Order and the left rail open the same popup.
function bukaRiwayat() {
	// Load invoice history data before showing
	loadInvoiceHistoryData();
	loadMenunggu();
	showInvoiceManagement.value = true;
}

function openHistoryDialog() {
	if (!shiftStore.isSpgMode && !shiftStore.isKepalaToko) {
		bukaRiwayat();
		return;
	}
	// Kepala Toko sees the branch's invoices (view only), an SPG their own
	if (!shiftStore.isKepalaToko) {
		showSpgInvoicesDialog.value = true;
		return;
	}
	if (!shiftStore.hasOpenShift) {
		return;
	}

	uiStore.showHistoryDialog = true;
}

function formatCurrency(amount) {
	return formatCurrencyUtil(Number.parseFloat(amount || 0), shiftStore.profileCurrency);
}

async function confirmLogout() {
	logoutAfterClose.value = false;
	_initializedKey = null;
	await cleanupUserSession();
	session.logout.submit();
}

function logoutWithCloseShift() {
	// Open close shift dialog and remember to logout after closing
	logoutAfterClose.value = true;
	uiStore.showLogoutDialog = false;
	uiStore.showCloseShiftDialog = true;
}

async function handleSaveDraft() {
	const savedDraft = await draftsStore.saveDraftInvoice(
		cartStore.invoiceItems,
		cartStore.customer,
		cartStore.posProfile,
		cartStore.appliedOffers,
		cartStore.currentDraftId
	);
	if (savedDraft) {
		cartStore.clearCart();
		// Reset cart hash when cart is saved as draft and cleared
		previousCartHash = "";
	}
}

async function handleLoadDraft(draft) {
	try {
		// If current cart has items, save it as draft before loading new one
		if (!cartStore.isEmpty) {
			const saved = await draftsStore.saveDraftInvoice(
				cartStore.invoiceItems,
				cartStore.customer,
				cartStore.posProfile,
				cartStore.appliedOffers,
				cartStore.currentDraftId
			);

			if (!saved) {
				showError(
					__(
						"Failed to save current cart. Draft loading cancelled to prevent data loss."
					)
				);
				return;
			}
			// No need to clear here as we're about to overwrite cart contents
		}

		const draftData = await draftsStore.loadDraft(draft);
		cartStore.invoiceItems = draftData.items;
		// Drafts saved before cart lines had an id get one
		cartStore.ensureLineIds();
		cartStore.setCustomer(draftData.customer);
		cartStore.currentDraftId = draft.draft_id; // Set current draft ID

		// Rebuild incremental cache to recalculate totals
		cartStore.rebuildIncrementalCache();

		// Restore applied offers if they were saved
		if (draftData.applied_offers && draftData.applied_offers.length > 0) {
			cartStore.appliedOffers = draftData.applied_offers;
			// Trigger offer reapplication to ensure they apply to all items
			await cartStore.reapplyOffer(shiftStore.currentProfile);
		}

		// Initialize cart hash for the loaded cart so watchers work correctly
		previousCartHash = computeCartHash();

		uiStore.showDraftDialog = false;
	} catch (error) {
		log.error("Error loading draft:", error);
	}
}

function handleDiscountApplied(discount) {
	cartStore.applyDiscountToCart(discount);
	uiStore.showCouponDialog = false;
}

function handleDiscountRemoved() {
	cartStore.removeDiscountFromCart();
}

async function handleApplyOffer(offer) {
	const success = await cartStore.applyOffer(
		offer,
		shiftStore.currentProfile,
		offersDialogRef.value
	);
	if (success) {
		uiStore.showOffersDialog = false;
	}
}

function handleBatchSerialSelected(batchSerial) {
	if (cartStore.pendingItem) {
		// Use quantity from batchSerial if provided (for multiple serial numbers), otherwise use pendingItemQty
		const qty = batchSerial.quantity || cartStore.pendingItemQty;
		const itemToAdd = {
			...cartStore.pendingItem,
			quantity: qty,
			...batchSerial,
		};
		try {
			cartStore.addItem(itemToAdd, qty, false, shiftStore.currentProfile);
			cartStore.clearPendingItem();
		} catch (error) {
			showError(error.message);
		}
	}
}

async function handleCustomerCreated(newCustomer) {
	cartStore.setCustomer(newCustomer);
	uiStore.showCreateCustomerDialog = false;
	editCustomer.value = null; // Clear edit mode

	// Customer lama yang dipakai dari form tidak boleh menimpa cache yang sudah
	// punya data lebih lengkap (email, dsb.) dengan salinan yang lebih tipis.
	const sudahAda = customerSearchStore.allCustomers.some((c) => c.name === newCustomer.name);
	if (!newCustomer._existing || !sudahAda) {
		await customerSearchStore.addCustomerToCache(newCustomer);
	}

	if (newCustomer._existing) {
		showSuccess(__("{0} selected", [newCustomer.customer_name]));
	} else {
		showSuccess(__("{0} created and selected", [newCustomer.customer_name]));
	}
}

async function handleCustomerUpdated(updatedCustomer) {
	cartStore.setCustomer(updatedCustomer);
	uiStore.showCreateCustomerDialog = false;
	editCustomer.value = null; // Clear edit mode

	// Update customer in IndexedDB cache for instant search availability
	await customerSearchStore.addCustomerToCache(updatedCustomer);

	showSuccess(__("{0} updated", [updatedCustomer.customer_name]));
}

async function handleRefresh() {
	try {
		log.info("Manual refresh initiated (items, customers, stock)");

		// Refresh items, customers, and stock in parallel
		await Promise.all([
			// Refresh items from server (force server fetch)
			itemStore.loadAllItems(shiftStore.profileName, true),
			// Refresh customers from server (force reload)
			customerSearchStore.loadAllCustomers(shiftStore.profileName, true),
			// Refresh stock from server (preserves reservations internally)
			stockStore.refresh(null, shiftStore.profileWarehouse),
		]);

		// Refresh cache stats to update "Last Updated" timestamp
		const stats = await offlineWorker.getCacheStats();
		itemStore.cacheStats = stats;

		log.success("Manual refresh completed (items, customers, stock)");
	} catch (error) {
		log.error("Manual refresh failed:", error);
	}
}

function handleClearCache() {
	showClearCacheDialog.value = true;
}

async function confirmClearCache() {
	try {
		// Keep overlay open to show clearing animation
		log.info("Clearing cached data...");

		// Import the clear functions from db.js
		const { clearCachedData, clearBrowserCache } = await import("@/utils/offline/db.js");

		// Clear IndexedDB cache (preserves invoices, drafts, and settings by default)
		const dbResult = await clearCachedData({
			preserveInvoices: true,
			preserveDrafts: true,
			preserveSettings: true,
		});

		// Clear browser localStorage and sessionStorage
		const browserResult = clearBrowserCache();

		if (dbResult.success && browserResult.success) {
			log.success("Cache cleared successfully", {
				db: dbResult.cleared,
				browser: browserResult.cleared,
			});

			// Invalidate item store cache
			itemStore.invalidateCache();

			// Reload items to fetch fresh data
			if (itemsSelectorRef.value) {
				await itemsSelectorRef.value.loadItems();
			}

			// Refresh stock
			await stockStore.refresh(null, shiftStore.profileWarehouse);

			// Update cache stats
			const stats = await offlineWorker.getCacheStats();
			itemStore.cacheStats = stats;

			// Close overlay and reset state
			showClearCacheDialog.value = false;
			if (clearCacheOverlayRef.value) {
				clearCacheOverlayRef.value.reset();
			}

			showSuccess(__("All cached data has been cleared successfully"));
		} else {
			throw new Error("Failed to clear cache completely");
		}
	} catch (error) {
		log.error("Error clearing cache:", error);

		// Close overlay on error
		showClearCacheDialog.value = false;
		if (clearCacheOverlayRef.value) {
			clearCacheOverlayRef.value.reset();
		}

		showError(__("Failed to clear cache. Please try again."));
	}
}

async function handleEditOfflineInvoice(invoice) {
	try {
		if (offlineStore.isSyncing) {
			showWarning(__("Cannot edit while syncing — please wait for sync to finish."));
			return;
		}

		if (invoice.data?.was_printed) {
			uiStore.showError(
				__("Cannot edit printed invoice"),
				__(
					"A receipt for this invoice was already printed — the customer may have a physical copy. Use Return Invoice to issue a credit note instead."
				)
			);
			return;
		}

		cartStore.clearCart();

		const invoiceData = invoice.data;

		if (invoiceData.customer) {
			cartStore.setCustomer(invoiceData.customer);
		}

		if (invoiceData.items && invoiceData.items.length > 0) {
			// Add on rows go back onto their base line instead of becoming cart lines.
			const addonsByKey = {};
			for (const row of invoiceData.items) {
				if (!row.custom_addon_parent_key) continue;
				(addonsByKey[row.custom_addon_parent_key] ||= []).push({
					item_code: row.custom_addon_item || null,
					addon_group: row.custom_addon_group || null,
					item_name: row.custom_addon_item ? row.item_name : row.custom_addon_group,
					amount: row.rate,
				});
			}

			for (const item of invoiceData.items) {
				if (item.custom_addon_parent_key) continue;
				// Use autoAdd=true to skip stock validation when loading saved invoices
				// Check both quantity and qty fields since items are stored with 'quantity'
				// Every saved row is its own line (a tinted can has its own job)
				const line = cartStore.addItem(
					item,
					item.quantity || item.qty || 1,
					true,
					shiftStore.currentProfile,
					{ into: "new" }
				);
				const addons = addonsByKey[item.custom_addon_key];
				if (addons) {
					cartStore.setItemAddons(line.line_id, item.uom || item.stock_uom, addons);
				}
				if (item.custom_tinting_job) {
					cartStore.setItemTinting(line.line_id, item.uom || item.stock_uom, {
						job: item.custom_tinting_job,
						hpp_tinta: item.custom_hpp_tinta,
					});
				}
			}
		}

		// Initialize cart hash for the loaded cart so watchers work correctly
		previousCartHash = computeCartHash();

		// Record the edit source so the next checkout can supersede the
		// original queue row (preserving audit trail instead of deleting it).
		editingOfflineContext = {
			originalQueueId: invoice.id,
			originalOfflineId: invoice.offline_id,
		};

		showSuccess(__("Invoice loaded to cart for editing"));
	} catch (error) {
		log.error("Error editing offline invoice:", error);
	}
}

async function handleDeleteOfflineInvoice(invoiceId) {
	try {
		if (offlineStore.isSyncing) {
			showWarning(__("Cannot delete while syncing — please wait for sync to finish."));
			return;
		}
		await offlineStore.deleteOfflineInvoice(invoiceId);
	} catch (error) {
		log.error("Error deleting offline invoice:", error);
	}
}

async function handleSyncClick() {
	if (offlineStore.hasPendingInvoices) {
		await offlineStore.loadPendingInvoices();
		uiStore.showOfflineInvoicesDialog = true;
		return;
	}

	showSuccess(__("No pending invoices to sync"));
}

async function handleSyncAll() {
	if (offlineStore.isOffline) {
		showWarning(__("Cannot sync while offline"));
		return;
	}

	try {
		const result = await offlineStore.syncAllPending();

		// Refresh stock after successful sync (when online)
		if (result.success > 0 && itemsSelectorRef.value) {
			await itemsSelectorRef.value.loadItems();
		}

		if (result.failed > 0 && result.errors && result.errors.length > 0) {
			const firstError = result.errors[0];
			const errorContext = parseError(firstError.error);

			uiStore.showError(
				errorContext.title,
				__(
					"Failed to sync invoice for {0}\n\n${1}\n\nYou can delete this invoice from the offline queue if you don't need it.",
					[firstError.customer, errorContext.message]
				),
				errorContext.technicalDetails || __("Invoice ID: {0}", [firstError.invoiceId]),
				"sync",
				{ failedInvoiceId: firstError.invoiceId }
			);
		} else if (result.failed > 0) {
			showWarning(__("{0} invoice(s) failed to sync", [result.failed]));
		}
	} catch (error) {
		log.error("Sync error:", error);
		const errorContext = parseError(error);
		uiStore.showError(
			errorContext.title,
			errorContext.message,
			errorContext.technicalDetails,
			"sync"
		);
	}
}

// Resizable layout helpers
function updateLayoutBounds() {
	if (!containerRef.value) return;
	const containerWidth = containerRef.value.offsetWidth;
	uiStore.updateLayoutBounds(containerWidth);
}

function startResize(event) {
	if (!containerRef.value || !dividerRef.value) {
		return;
	}
	if (event.isPrimary === false) {
		return;
	}
	if (event.button !== undefined && event.button !== 0 && event.pointerType !== "touch") {
		return;
	}

	updateLayoutBounds();

	resizeState = {
		pointerId: event.pointerId,
		startX: event.clientX,
		startWidth: uiStore.leftPanelWidth,
		containerWidth: containerRef.value?.offsetWidth ?? 1120,
	};

	uiStore.setResizing(true);

	bodyStyleSnapshot = {
		cursor: document.body.style.cursor,
		userSelect: document.body.style.userSelect,
	};

	// Add document-level event listeners for dragging
	document.addEventListener("pointermove", handleResize);
	document.addEventListener("pointerup", stopResize);
	document.addEventListener("pointercancel", stopResize);

	dividerRef.value.setPointerCapture?.(event.pointerId);
	document.body.style.cursor = "col-resize";
	document.body.style.userSelect = "none";
	event.preventDefault();
}

function handleResize(event) {
	if (
		!uiStore.isResizing ||
		!resizeState ||
		(event.pointerId ?? resizeState.pointerId) !== resizeState.pointerId
	) {
		return;
	}

	event.preventDefault();

	const containerWidth = containerRef.value?.offsetWidth ?? resizeState.containerWidth;
	resizeState.containerWidth = containerWidth;

	const deltaX = event.clientX - resizeState.startX;
	// In RTL, dragging right should decrease width, so invert deltaX
	const adjustedDelta = isRTL.value ? -deltaX : deltaX;
	const rawWidth = resizeState.startWidth + adjustedDelta;

	uiStore.setLeftPanelWidth(rawWidth, containerWidth);
}

function stopResize(event) {
	if (!uiStore.isResizing || !resizeState) {
		return;
	}

	if (event?.pointerId !== undefined && event.pointerId !== resizeState.pointerId) {
		return;
	}

	if (event?.preventDefault) {
		event.preventDefault();
	}

	// Remove document-level event listeners
	document.removeEventListener("pointermove", handleResize);
	document.removeEventListener("pointerup", stopResize);
	document.removeEventListener("pointercancel", stopResize);

	if (dividerRef.value?.hasPointerCapture?.(resizeState.pointerId)) {
		dividerRef.value.releasePointerCapture(resizeState.pointerId);
	}

	uiStore.setResizing(false);
	resizeState = null;
	restoreBodyStyles();
	updateLayoutBounds();
}

function restoreBodyStyles() {
	if (!bodyStyleSnapshot) {
		return;
	}

	document.body.style.cursor = bodyStyleSnapshot.cursor || "";
	document.body.style.userSelect = bodyStyleSnapshot.userSelect || "";
	bodyStyleSnapshot = null;
}

// Management and Promotion handlers
function handleManagementMenuClick(menuItem) {
	if (menuItem === "promotions") {
		showPromotionManagement.value = true;
	} else if (menuItem === "settings") {
		showPOSSettings.value = true;
	} else if (menuItem === "invoices") {
		bukaRiwayat();
	} else if (menuItem === "tinta") {
		showPemakaianTintaDialog.value = true;
	} else if (menuItem === "persetujuan") {
		bukaPersetujuan();
	} else if (menuItem === "kas-kecil") {
		showKasKecilDialog.value = true;
	} else if (menuItem === "panduan") {
		showPanduanDialog.value = true;
	} else if (menuItem === "products") {
		// Open Stock Lookup dialog in search mode
		showStockLookup.value = true;
	}
}

// Load invoice history data
async function loadInvoiceHistoryData() {
	log.info("Loading invoice history data for profile:", shiftStore.profileName);

	// Also reload drafts
	await draftsStore.loadDrafts();

	// Check if offline - use cached data
	if (offlineStore.isOffline) {
		log.info("Offline mode - loading invoice history from cache");
		try {
			const cachedInvoices = await getCachedInvoiceHistory(shiftStore.profileName, {
				limit: 100,
			});
			invoiceHistoryData.value = cachedInvoices || [];
			log.info("Loaded", invoiceHistoryData.value.length, "invoices from offline cache");
		} catch (error) {
			log.error("Error loading cached invoice history:", error);
			invoiceHistoryData.value = [];
		}
		return;
	}

	try {
		// Use custom API from pos_next.api.invoices
		const result = await call("pos_next.api.invoices.get_invoices", {
			pos_profile: shiftStore.profileName,
			limit: 100,
		});

		invoiceHistoryData.value = result || [];
		log.info("Loaded invoice history:", invoiceHistoryData.value.length, "invoices");

		// Cache invoices for offline use
		if (result && result.length > 0) {
			cacheInvoiceHistory(result, shiftStore.profileName);
		}
	} catch (error) {
		log.error("Error loading invoice history:", error);

		// Fallback to cached data on error
		try {
			const cachedInvoices = await getCachedInvoiceHistory(shiftStore.profileName, {
				limit: 100,
			});
			if (cachedInvoices && cachedInvoices.length > 0) {
				invoiceHistoryData.value = cachedInvoices;
				log.info("Loaded", cachedInvoices.length, "invoices from cache (fallback)");
				return;
			}
		} catch (cacheError) {
			log.error("Error loading fallback cache:", cacheError);
		}

		invoiceHistoryData.value = [];
	}
}

// Handle invoice actions from InvoiceManagement
function handleViewInvoice(invoice) {
	selectedInvoiceForView.value = invoice.name || invoice;
	showInvoiceDetail.value = true;
}

const printingInvoices = ref(false);
const successIsOrder = computed(() => uiStore.lastDoctype === "Sales Order");
const successOrderRows = computed(() =>
	hasilPesananBaris(
		{
			grand_total: uiStore.lastInvoiceTotal,
			dibayar: uiStore.lastPaidAmount,
			kembalian: uiStore.lastKembalian,
			pindah_tunai: uiStore.lastPindahTunai,
		},
		formatCurrency
	)
);

async function printInvoices(
	names,
	{ throwOnError = false, doctype = "Sales Invoice", mode = "gabungan" } = {}
) {
	if (printingInvoices.value) {
		if (throwOnError)
			throw new Error(__("Pencetakan sebelumnya masih berlangsung. Silakan coba lagi."));
		return false;
	}
	printingInvoices.value = true;
	try {
		// Sales Order punya tanda terima sendiri dari server.
		if (doctype === "Sales Order")
			return await printOrderReceipts({ names, mode, silent: posSettingsStore.silentPrint });
		if (names.length === 1)
			return await handlePrintInvoice({ name: names[0], doctype }, { throwOnError });
		const result = await printInvoiceBatch(names, { silent: posSettingsStore.silentPrint });
		if (result?.success !== false) tandaiDicetak(names, doctype);
		return result;
	} catch (error) {
		log.error("Batch print failed:", error);
		if (doctype === "Sales Order") {
			if (throwOnError) throw error;
			showError(serverMessage(error, __("Tanda terima belum tercetak. Silakan cetak lagi.")));
			return false;
		}
		if (error.notaHutang) showError(serverMessage(error, __("Nota hutang belum tercetak.")));
		window.frappe?.msgprint({
			title: __("Cetak nota gagal"),
			message: __(
				"Semua nota belum berhasil disiapkan untuk dicetak. Silakan cetak ulang seluruh batch."
			),
			indicator: "red",
		});
		if (throwOnError) throw error;
		return false;
	} finally {
		printingInvoices.value = false;
	}
}

/**
 * Temporary offline receipts: one per company the sale bills (saleSplit
 * preview), named `<offline id>-<abbr>`. Each receipt carries its own
 * company's tax; the basket discount is shared out by what each company
 * bills, and the session company's receipt carries the change.
 */
function splitOfflineReceipt(doc, preparedItems) {
	const split = cartStore.saleSplit;
	const isSplit =
		split.groups.length > 1 || (split.groups[0] && split.groups[0].company !== split.company);
	if (!isSplit) return [doc];

	const groups = splitSubmissionItems(preparedItems, split);
	// Submitted rates are prices after discount, tax included where the template includes it
	const taxes = groups.map((group) =>
		cartStore.taxOnGross(
			roundCurrency(
				group.items.reduce(
					(sum, row) => sum + (Number(row.qty) || 0) * (Number(row.rate) || 0),
					0
				)
			),
			group.company
		)
	);
	const bills = taxes.map(({ net, tax }) => net + tax);
	const totalBill = bills.reduce((sum, bill) => sum + bill, 0) || 1;
	const totals = bills.map((bill) => roundCurrency((doc.grand_total * bill) / totalBill));
	const othersTotal = totals.slice(1).reduce((sum, total) => sum + total, 0);
	totals[0] = roundCurrency(doc.grand_total - othersTotal);

	return groups.map((group, index) => {
		const paid = index ? totals[index] : roundCurrency(doc.paid_amount - othersTotal);
		return {
			...doc,
			name: `${doc.name}-${group.abbr}`,
			company: group.company,
			items: group.items.map((item) => ({ ...item, quantity: item.qty })),
			grand_total: totals[index],
			total_taxes_and_charges: taxes[index].tax,
			payments: [],
			paid_amount: paid,
			change_amount: index ? 0 : doc.change_amount,
			outstanding_amount: Math.max(0, totals[index] - paid),
			status: Math.max(0, totals[index] - paid) < 0.01 ? "Paid" : "Unpaid",
		};
	});
}

// "Siap dicetak" goes once the nota is printed (nextend.riwayat_nota). Not awaited: a failure
// only leaves the mark. Orders and offline receipts have no mark.
function tandaiDicetak(names, doctype = "Sales Invoice") {
	if (doctype !== "Sales Invoice" || offlineStore.isOffline) return;
	const nota = names.filter((name) => name && !name.startsWith("pos_offline"));
	if (!nota.length) return;
	call("nextend.riwayat_nota.tandai_dicetak", { names: JSON.stringify(nota) })
		.then(() => {
			riwayatRefreshToken.value += 1;
		})
		.catch((error) => log.warn("Gagal menandai nota sudah dicetak:", error));
}

function cetakPesananOtomatis(names) {
	return autoPrintOrderReceipts(names, {
		enabled: shiftStore.autoPrintEnabled || posSettingsStore.silentPrint,
		print: (list) => printInvoices(list, { doctype: "Sales Order", throwOnError: true }),
		onError: (error) => {
			log.error("Order receipt auto-print error:", error);
			showWarning(__("Dokumen sudah terbit. Gunakan tombol Cetak untuk mencoba lagi."));
		},
	});
}

// Centralized print handler - uses printInvoice.js utilities
async function handlePrintInvoice(invoiceData, { throwOnError = false } = {}) {
	try {
		invoiceData = await hydrateLocalOnlyInvoice(invoiceData || {});
		const offlineSnapshot = uiStore.lastOfflinePrintDoc;
		if (
			invoiceData?.name &&
			offlineSnapshot?.name === invoiceData.name &&
			offlineSnapshot.items?.length > 0
		) {
			invoiceData = offlineSnapshot;
		}

		// Silent print path — send directly to thermal printer via QZ Tray
		if (posSettingsStore.silentPrint) {
			const result = await printWithSilentFallback(invoiceData);
			if (!result.success) {
				throw result.error?.notaHutang ? result.error : new Error(__("Failed to print invoice"));
			}
			if (result.method === "browser") {
				log.info("Used browser print fallback");
			}
			tandaiDicetak([invoiceData.name], invoiceData.doctype);
			return;
		}

		// Standard browser print path
		if (invoiceData.items && Array.isArray(invoiceData.items)) {
			await printInvoice(invoiceData);
		} else {
			// If it's just an invoice object with name, fetch and print
			// printInvoiceByName will automatically fetch the print format from the invoice's POS Profile
			await printInvoiceByName(invoiceData.name);
		}
		tandaiDicetak([invoiceData.name], invoiceData.doctype);
	} catch (error) {
		log.error("Error printing invoice:", error);
		if (throwOnError) throw error;
		if (error.notaHutang) {
			showError(serverMessage(error, __("Nota hutang belum tercetak.")));
			return false;
		}
		window.frappe?.msgprint({
			title: "Error",
			message: "Failed to print invoice",
			indicator: "red",
		});
		return false;
	}
}

// Note: handleLoadDraft already exists above, will delegate to it
function handleLoadDraftFromManagement(draft) {
	handleLoadDraft(draft);
	showInvoiceManagement.value = false;
}

function handleDeleteDraft(draftId) {
	draftsStore.deleteDraft(draftId);
}

async function handleWarehouseChanged(newWarehouse) {
	log.info("Warehouse changed to:", newWarehouse);

	try {
		// Update the shift store with new warehouse
		if (shiftStore.currentProfile) {
			shiftStore.currentProfile.warehouse = newWarehouse;
		}

		// Clear item search cache to force reload from new warehouse
		itemStore.invalidateCache();

		// Reload items with new warehouse stock quantities
		if (itemsSelectorRef.value) {
			await itemsSelectorRef.value.loadItems();
		}

		showSuccess(__("Switched to {0}. Stock quantities refreshed.", [newWarehouse]));
	} catch (error) {
		log.error("Error handling warehouse change:", error);
		showWarning(__("Warehouse updated but failed to reload stock. Please refresh manually."));
	}
}

function handlePromotionSaved(data) {
	showSuccess(data.message || __("Promotion saved successfully"));
}

// Optimized tab switching for mobile with RAF for smooth transitions
function handleTabSwitch(tab) {
	// Use requestAnimationFrame to ensure smooth transitions
	requestAnimationFrame(() => {
		uiStore.setMobileTab(tab);
	});
}
</script>
