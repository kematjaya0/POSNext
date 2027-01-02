<template>
	<Dialog
		v-model="show"
		:options="{
			title: isSalesOrder ? __('Pembayaran Sales Order') : __('Pembayaran Sales Invoice'),
			size: dynamicDialogSize,
		}"
	>
		<template #body-content>
			<!-- Two Column Layout - auto-sized on mobile, constrained on desktop -->
			<div
				data-pay-dialog
				:class="[
					'grid grid-cols-1 items-stretch',
					phoneUi ? 'pay-phone' : 'lg:grid-cols-5',
					wizardOn ? 'lg:grid-rows-[auto_minmax(0,1fr)]' : '',
					dynamicGap,
					isMobileView || phoneUi ? '' : 'overflow-hidden',
				]"
				:style="isMobileView || phoneUi ? {} : { height: dialogContentMaxHeight }"
			>
				<!-- Langkah pembayaran (desktop): hanya langkah yang berlaku untuk transaksi ini -->
				<PaymentStepBar
					v-if="wizardOn"
					class="lg:col-span-5"
					:steps="steps"
					:active="activeStep"
					@go="goStep"
				/>
				<!-- Phone layout (Kepala Toko / SPG): big total, method pills, amount received on an
				     in-app keypad, sticky Bayar. Same state and functions as the rest of the dialog. -->
				<MobilePaymentPanel
					v-if="phoneUi"
					:total="roundCurrency(grandTotal)"
					:symbol="currencySymbol"
					:method-name="lastSelectedMethod?.mode_of_payment || ''"
					:amount="phoneMethodAmount"
					:due="phoneDue"
					:remaining="remainingAmount"
					:change="changeAmount"
					:overpay-allowed="allowsOverpayment"
					:is-cash="isLastMethodCash"
					:exact-only="phoneExactOnly"
					:entries="paymentEntries"
					:can-pay="phoneCanPay"
					:hint-fix="Boolean(phoneFix)"
					@fix="phoneGoFix"
					:busy="phoneBusy || isSubmitting"
					:pay-label="phonePayLabel"
					:hint="phoneHint"
					:allow-credit="canPayOnAccount"
					:mode-labels="phoneModeLabels"
					:notice="isCodUnpaid && phoneUi ? codPaymentNotice : ''"
					:notice-bold="isCodUnpaid && phoneUi ? codNoDpBoldNotice : ''"
					@set-amount="setMethodAmount"
					@pas="phoneUsePas"
					@remove="removePaymentEntry"
					@select-entry="phoneSelectEntry"
					@pay="phonePay"
					@credit="addCreditAccountPayment"
				/>
				<!-- Bayar step (desktop): cards per nota, one row per payment, totals on the right -->
				<PaymentBayar
					v-if="wizardBayar"
					:notas="payRows.notasView.value"
					:rows="payRows.rowsView.value"
					:buttons="payRows.buttons.value"
					:other-methods="payRows.otherMethods.value"
					:show-credit="payRows.showCredit.value"
					:credit-left="payRows.creditLeft.value"
					:can-tempo="Boolean(allowCreditSale)"
					:payment-notice="codPaymentNotice"
					:payment-notice-bold="isCodUnpaid ? codNoDpBoldNotice : ''"
					:panel="payPanel"
					:prev="stepNav.prev"
					:currency="currency"
					:sender-label="customerLabel"
					@add="onPayAdd"
					@amount="payRows.setAmount"
					@remove="payRows.remove"
					@proof="uploadPayProof"
					@field="payRows.setField"
					@jam="payRows.setJam"
					@quick="payRows.quickCash"
					@pay="completePayment()"
					@tempo="addCreditAccountPayment"
					@writeoff="applyWriteOff = $event"
					@go="goStep"
				/>
				<!-- Left Column (2/5): Sales Person + Invoice Summary -->
				<div
					v-show="!wizardBayar"
					:class="[
						'flex flex-col min-h-0',
						phoneUi
							? 'order-4'
							: stepIs('bayar')
								? transferRows.length ? 'lg:col-span-3' : 'lg:col-span-2'
								: 'lg:col-span-5',
						isSmallMobile ? 'gap-1' : 'gap-1.5',
						isMobileView || phoneUi
							? 'overflow-visible'
							: transferRows.length ? 'overflow-y-auto' : 'overflow-hidden',
					]"
					:style="{ maxHeight: isMobileView || phoneUi ? 'none' : dynamicLeftColumnHeight }"
				>
					<!-- Nota or order: chosen again here so the cashier confirms it
					     before paying (the cart's toggle is small and easy to miss) -->
					<div
						v-if="allowDoctypeSwitch"
						v-show="stepIs('transaksi')"
						class="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1"
						role="radiogroup"
						:aria-label="__('Jenis transaksi')"
					>
						<button
							v-for="option in doctypeOptions"
							:key="option.value"
							type="button"
							role="radio"
							:aria-checked="targetDoctype === option.value"
							:disabled="isSubmitting || Boolean(lockedDoctype && lockedDoctype !== option.value)"
							:title="
								lockedDoctype && lockedDoctype !== option.value
									? lockedReason || __('Sales Invoice ini berasal dari Sales Order')
									: ''
							"
							:class="[
								'flex flex-col items-center rounded-md px-2 py-2 text-center transition-colors',
								targetDoctype === option.value
									? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-300'
									: 'text-gray-600 hover:text-gray-900',
								lockedDoctype && lockedDoctype !== option.value
									? 'opacity-40 cursor-not-allowed hover:text-gray-600'
									: '',
							]"
							@click="!lockedDoctype && emit('update:targetDoctype', option.value)"
						>
							<span class="text-sm font-semibold">{{ option.label }}</span>
							<span class="text-[11px] text-gray-500">{{ option.hint }}</span>
						</button>
					</div>

					<p
						v-if="allowDoctypeSwitch && lockedReason && lockedDoctype"
						v-show="stepIs('transaksi')"
						class="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1.5 text-xs font-medium text-orange-800"
						data-test="locked-reason"
					>
						{{ lockedReason }}
					</p>

					<!-- Tanggal pengiriman (Sales Order) dan No. PO customer, dicek di langkahnya sendiri -->
					<PaymentTransaksiFields
						v-show="stepIs('transaksi')"
						v-model:delivery-date="deliveryDate"
						v-model:po-no="poNo"
						:is-sales-order="isSalesOrder"
						:readonly="Boolean(fixedOrder)"
						:min="today"
						:date-error="transaksiCheck.deliveryDate?.text || ''"
						:po-error="transaksiCheck.poNo?.text || ''"
						:phone="phoneUi"
					/>
					<p
						v-if="transaksiCheck.umum"
						v-show="stepIs('transaksi')"
						class="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700"
						data-test="umum-problem"
					>
						{{ __(transaksiCheck.umum.text) }}
					</p>

					<!-- Sales Person Selection (Compact) -->
					<!-- Single mode: the cashier picks the SPG in the cart, so only a locked (order) SPG shows here -->
					<div
						data-test="dialog-sales-person"
						v-show="stepIs('sales')"
						v-if="
							!fixedOrder &&
							settingsStore.enableSalesPersons &&
							!(settingsStore.isSingleSalesPerson && !lockedSalesPerson)
						"
						:class="[
							'rounded-lg p-2',
							!isSalesPersonValid
								? 'bg-red-50 border-2 border-red-300'
								: 'bg-purple-50 border border-purple-200',
						]"
					>
						<!-- Single Mode: Show selected person or dropdown -->
						<template v-if="settingsStore.isSingleSalesPerson">
							<!-- Show selected person as a nice display -->
							<div
								v-if="selectedSalesPersons.length > 0"
								class="flex items-center justify-between"
							>
								<div class="flex items-center gap-2">
									<svg
										class="w-4 h-4 text-purple-600"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
									>
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											stroke-width="2"
											d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
										/>
									</svg>
									<span class="text-sm font-medium text-gray-900">
										{{
											selectedSalesPersons[0].sales_person_name ||
											selectedSalesPersons[0].sales_person
										}}
									</span>
								</div>
								<span v-if="lockedSalesPerson" class="text-xs text-purple-600">
									{{ __("dari pesanan SPG") }}
								</span>
								<button
									v-else
									@click="clearSalesPersons"
									class="text-purple-500 hover:text-purple-700 p-1 rounded hover:bg-purple-100"
									:title="__('Change sales person')"
								>
									<svg
										class="w-4 h-4"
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
								</button>
							</div>
							<!-- Show dropdown when no selection -->
							<div v-else ref="salesPersonDropdownRef">
								<label
									class="text-xs font-medium text-purple-700 flex items-center gap-1 mb-1"
								>
									<svg
										class="w-3.5 h-3.5"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
									>
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											stroke-width="2"
											d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
										/>
									</svg>
									{{ __("Sales Person") }}
									<span class="text-red-500">*</span>
									<!-- Refresh: re-fetch sales persons from server -->
									<button
										@click.prevent="refreshSalesPersons"
										class="ms-auto p-0.5 text-purple-500 hover:text-purple-700 rounded hover:bg-purple-100 transition-colors"
										:class="{ 'animate-spin': loadingSalesPersons }"
										:title="__('Refresh sales persons')"
										:disabled="loadingSalesPersons"
									>
										<svg
											class="w-3.5 h-3.5"
											fill="none"
											stroke="currentColor"
											viewBox="0 0 24 24"
										>
											<path
												stroke-linecap="round"
												stroke-linejoin="round"
												stroke-width="2"
												d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
											/>
										</svg>
									</button>
								</label>
								<div class="relative">
									<input
										v-model="salesPersonSearch"
										type="text"
										:placeholder="
											loadingSalesPersons
												? __('Loading...')
												: __('Select sales person...')
										"
										@focus="onSalesPersonFocus"
										@blur="handleSalesPersonBlur"
										class="w-full px-3 py-2 ps-3 pe-8 text-xs border rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent bg-white"
										:class="
											!isSalesPersonValid
												? 'border-red-300'
												: 'border-purple-300'
										"
									/>
									<svg
										class="w-4 h-4 text-purple-500 absolute end-2 top-1/2 -translate-y-1/2 pointer-events-none transition-transform"
										:class="{ 'rotate-180': salesPersonDropdownOpen }"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
									>
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											stroke-width="2"
											d="M19 9l-7 7-7-7"
										/>
									</svg>
									<!-- Dropdown -->
									<div
										v-if="
											salesPersonDropdownOpen &&
											availableSalesPersons.length > 0
										"
										class="absolute z-50 mt-1 w-full max-h-40 overflow-y-auto border border-purple-200 rounded-lg bg-white shadow-lg"
									>
										<div
											v-for="person in availableSalesPersons"
											:key="person.name"
											@mousedown.prevent="addSalesPerson(person)"
											class="flex items-center justify-between p-2 hover:bg-purple-50 cursor-pointer border-b border-purple-100 last:border-b-0 text-xs"
										>
											<span class="font-medium text-gray-900">{{
												person.sales_person_name || person.name
											}}</span>
											<span
												v-if="person.commission_rate"
												class="text-purple-500 text-[10px]"
											>
												{{ person.commission_rate }}% {{ __("comm.") }}
											</span>
										</div>
									</div>
									<!-- No Results -->
									<div
										v-if="
											salesPersonDropdownOpen &&
											availableSalesPersons.length === 0 &&
											!loadingSalesPersons
										"
										class="absolute z-50 mt-1 w-full border border-purple-200 rounded-lg bg-white shadow-lg"
									>
										<div class="text-center py-3 text-xs text-gray-500">
											{{ __("No sales persons available") }}
										</div>
									</div>
								</div>
								<!-- Validation message -->
								<div
									v-if="!isSalesPersonValid"
									class="mt-1 text-xs text-red-600 flex items-center gap-1"
								>
									<svg class="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
										<path
											fill-rule="evenodd"
											d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
											clip-rule="evenodd"
										/>
									</svg>
									{{ __("Sales person is required") }}
								</div>
							</div>
						</template>

						<!-- Multiple Mode: Show label, dropdown, and chips -->
						<template v-else>
							<!-- Label with required indicator -->
							<div class="flex items-center justify-between mb-1.5">
								<label
									class="text-xs font-medium text-purple-700 flex items-center gap-1"
								>
									<svg
										class="w-3.5 h-3.5"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
									>
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											stroke-width="2"
											d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
										/>
									</svg>
									{{ __("Sales Persons") }}
									<span class="text-red-500">*</span>
									<!-- Refresh: re-fetch sales persons from server -->
									<button
										@click.prevent="refreshSalesPersons"
										class="ms-1 p-0.5 text-purple-500 hover:text-purple-700 rounded hover:bg-purple-100 transition-colors"
										:class="{ 'animate-spin': loadingSalesPersons }"
										:title="__('Refresh sales persons')"
										:disabled="loadingSalesPersons"
									>
										<svg
											class="w-3.5 h-3.5"
											fill="none"
											stroke="currentColor"
											viewBox="0 0 24 24"
										>
											<path
												stroke-linecap="round"
												stroke-linejoin="round"
												stroke-width="2"
												d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
											/>
										</svg>
									</button>
								</label>
								<span
									v-if="selectedSalesPersons.length > 0"
									class="text-[10px] text-purple-600"
								>
									{{ __("Total: {0}%", [Math.round(totalSalesAllocation)]) }}
								</span>
							</div>

							<!-- Search Input with dropdown -->
							<div class="relative" ref="salesPersonDropdownRef">
								<input
									v-model="salesPersonSearch"
									type="text"
									:placeholder="
										loadingSalesPersons
											? __('Loading...')
											: selectedSalesPersons.length > 0
											? __('Add another...')
											: __('Select sales person...')
									"
									@focus="onSalesPersonFocus"
									@blur="handleSalesPersonBlur"
									class="w-full px-3 py-2 ps-3 pe-8 text-xs border rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent bg-white"
									:class="
										!isSalesPersonValid
											? 'border-red-300'
											: 'border-purple-300'
									"
								/>
								<svg
									class="w-4 h-4 text-purple-500 absolute end-2 top-1/2 -translate-y-1/2 pointer-events-none transition-transform"
									:class="{ 'rotate-180': salesPersonDropdownOpen }"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M19 9l-7 7-7-7"
									/>
								</svg>

								<!-- Dropdown Results -->
								<div
									v-if="
										salesPersonDropdownOpen && availableSalesPersons.length > 0
									"
									class="absolute z-50 mt-1 w-full max-h-40 overflow-y-auto border border-purple-200 rounded-lg bg-white shadow-lg"
								>
									<div
										v-for="person in availableSalesPersons"
										:key="person.name"
										@mousedown.prevent="addSalesPerson(person)"
										class="flex items-center justify-between p-2 hover:bg-purple-50 cursor-pointer border-b border-purple-100 last:border-b-0 text-xs"
									>
										<span class="font-medium text-gray-900">{{
											person.sales_person_name || person.name
										}}</span>
										<span
											v-if="person.commission_rate"
											class="text-purple-500 text-[10px]"
										>
											{{ person.commission_rate }}% {{ __("comm.") }}
										</span>
									</div>
								</div>

								<!-- No Results -->
								<div
									v-if="
										salesPersonDropdownOpen &&
										availableSalesPersons.length === 0 &&
										!loadingSalesPersons
									"
									class="absolute z-50 mt-1 w-full border border-purple-200 rounded-lg bg-white shadow-lg"
								>
									<div class="text-center py-3 text-xs text-gray-500">
										{{
											salesPersons.length === 0
												? __("No sales persons available")
												: __("All sales persons selected")
										}}
									</div>
								</div>
							</div>

							<!-- Validation message -->
							<div
								v-if="!isSalesPersonValid"
								class="mt-1 text-xs text-red-600 flex items-center gap-1"
							>
								<svg class="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
									<path
										fill-rule="evenodd"
										d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
										clip-rule="evenodd"
									/>
								</svg>
								{{ __("Sales person is required") }}
							</div>

							<!-- Selected Sales Persons (chips) -->
							<div
								v-if="selectedSalesPersons.length > 0"
								class="mt-2 flex flex-wrap gap-1"
							>
								<div
									v-for="person in selectedSalesPersons"
									:key="person.sales_person"
									class="inline-flex items-center gap-1 px-2 py-1 bg-purple-100 border border-purple-300 rounded text-xs"
								>
									<span class="font-medium text-gray-900 truncate max-w-[120px]">
										{{ person.sales_person_name || person.sales_person }}
									</span>
									<span class="text-purple-600 font-semibold">
										{{ Math.round(person.allocated_percentage) }}%
									</span>
									<button
										@click="removeSalesPerson(person.sales_person)"
										class="text-purple-500 hover:text-purple-700"
									>
										<svg
											class="w-3 h-3"
											fill="currentColor"
											viewBox="0 0 20 20"
										>
											<path
												fill-rule="evenodd"
												d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
												clip-rule="evenodd"
											/>
										</svg>
									</button>
								</div>
								<!-- Clear all button -->
								<button
									v-if="selectedSalesPersons.length > 1"
									@click="clearSalesPersons"
									class="inline-flex items-center gap-1 px-2 py-1 text-xs text-red-600 hover:text-red-700"
								>
									<svg class="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
										<path
											fill-rule="evenodd"
											d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
											clip-rule="evenodd"
										/>
									</svg>
									{{ __("Clear all") }}
								</button>
							</div>
						</template>
					</div>

					<!-- Pengiriman (nextend): our own vehicle takes the goods to the customer -->
					<div
						v-if="allowDelivery && !isSalesOrder"
						v-show="stepIs('pengiriman')"
						data-fix-step="pengiriman"
						:class="[
							'rounded-lg p-2',
							isDeliveryValid
								? 'bg-sky-50 border border-sky-200'
								: 'bg-red-50 border-2 border-red-300',
						]"
					>
						<div class="flex flex-wrap items-center gap-x-4 gap-y-1">
							<!-- blur(): a focused input would swallow the numpad's keyboard keys -->
							<label
								class="flex items-center gap-1.5 text-xs font-semibold text-sky-800 cursor-pointer"
							>
								<input
									type="checkbox"
									v-model="dikirim"
									class="rounded border-[#DC4C31] text-[#DC4C31] focus:ring-[#DC4C31]"
									@change="$event.target.blur()"
								/>
								{{ __("Dikirim") }}
							</label>
							<label
								v-if="dikirim"
								class="flex items-center gap-1.5 text-xs font-semibold text-sky-800 cursor-pointer"
							>
								<input
									type="checkbox"
									v-model="bayarDiTempat"
									class="rounded border-[#DC4C31] text-[#DC4C31] focus:ring-[#DC4C31]"
									@change="$event.target.blur()"
								/>
								{{ __("Bayar di tempat (COD)") }}
							</label>
						</div>
						<template v-if="dikirim">
							<DeliveryRouteSelect v-model="jalurKirim" class="mt-1.5" />
							<DeliveryAddressFields
								v-model:alamat="alamatKirim"
								v-model:catatan="catatanKirim"
								:customer="customer?.name || customer || ''"
								class="mt-1.5"
							/>
							<p
								v-if="!isDeliveryValid"
								class="mt-1 text-xs font-semibold text-red-700"
								data-test="alamat-problem"
							>
								{{ __("Alamat pengiriman belum diisi. Ketik alamat tujuan di kolom alamat di atas, atau hilangkan centang Dikirim bila barang dibawa sendiri.") }}
							</p>
							<p v-if="isCodUnpaid" class="mt-1 text-xs font-medium text-sky-800">
								{{ __("Petugas pengiriman menagih {0} saat barang sampai.", [formatCurrency(remainingAmount)]) }}
							</p>
							<p v-if="isCodFullyPaid" class="mt-1 text-xs font-semibold text-red-700">
								{{ __("Nota sudah lunas. Matikan COD atau kurangi pembayaran di kasir.") }}
							</p>
						</template>
					</div>

					<!-- Faktur Pajak (nextend): the customer asks for a tax invoice from the PT; the tax consultant issues it -->
					<div
						v-if="fakturTersedia"
						v-show="stepIs('faktur')"
						data-fix-step="faktur"
						:class="[
							'rounded-lg p-2 flex flex-col gap-1.5',
							isFakturValid ? 'bg-amber-50 border border-amber-200' : 'bg-red-50 border-2 border-red-300',
						]"
					>
						<p v-if="fakturDariSpg" class="text-xs font-semibold text-amber-900" data-test="faktur-dari-spg">
							{{ __("Faktur pajak diminta oleh SPG") }}
						</p>
						<label v-else class="flex items-center gap-1.5 text-xs font-semibold text-amber-900 cursor-pointer min-h-[32px]">
							<input
								type="checkbox"
								v-model="mintaFaktur"
								class="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
								@change="$event.target.blur()"
							/>
							{{ __("Minta Faktur Pajak") }}
						</label>
						<template v-if="fakturDariSpg || mintaFaktur">
							<p v-if="fakturCustomerUmum" class="text-xs font-medium text-red-700">
								{{ __("Pilih atau buat customer dulu. Customer umum tidak punya NPWP/NIK untuk faktur. Atau hilangkan centang Minta Faktur Pajak.") }}
							</p>
							<template v-else-if="fakturKurang.length">
								<p class="text-xs font-medium text-red-700">
									{{ __("Data faktur customer belum lengkap: {0}. Lengkapi isian di bawah lalu tekan Simpan data faktur, atau hilangkan centang Minta Faktur Pajak.", [fakturKurang.join(", ")]) }}
								</p>
								<p v-if="fakturDariSpg" class="text-xs text-amber-900">
									{{ __("Pembayaran bisa dilanjutkan sambil menunggu data faktur dilengkapi.") }}
								</p>
								<div v-if="fakturInfo?.customer" class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
									<input
										v-model="fakturForm.npwp"
										type="text"
										inputmode="numeric"
										class="h-9 text-sm border border-gray-300 rounded px-2"
										:placeholder="__('NPWP / NIK (14 atau 16 digit)')"
									/>
									<input
										v-model="fakturForm.nama"
										type="text"
										class="h-9 text-sm border border-gray-300 rounded px-2"
										:placeholder="__('Nama di faktur (kosong = nama customer)')"
									/>
									<input
										v-model="fakturForm.alamat"
										type="text"
										class="h-9 text-sm border border-gray-300 rounded px-2"
										:placeholder="__('Alamat di faktur')"
									/>
									<input
										v-model="fakturForm.email"
										type="email"
										class="h-9 text-sm border border-gray-300 rounded px-2"
										:placeholder="__('Email untuk kirim faktur')"
									/>
								</div>
								<button
									v-if="fakturInfo?.customer"
									type="button"
									class="self-start h-9 px-3 text-xs font-semibold rounded bg-amber-600 text-white disabled:opacity-50"
									:disabled="fakturSaving"
									@click="saveFakturData"
								>
									{{ fakturSaving ? __("Menyimpan…") : __("Simpan data faktur") }}
								</button>
							</template>
							<p v-else-if="fakturEmail" class="text-xs text-amber-900">
								{{ __("Faktur pajak dikirim ke {0} setelah diterbitkan konsultan pajak.", [fakturEmail]) }}
							</p>
						</template>
					</div>

					<div v-if="customerCreditEnabled && totalAvailableCredit > 0" v-show="!wizardOn || stepIs('bayar')" class="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-emerald-700">
						<span class="text-xs font-semibold">{{ __("Credit Balance") }}</span>
						<span class="font-bold">{{ formatCurrency(remainingAvailableCredit) }}</span>
					</div>
					<div v-if="customerCreditEnabled && customerBalance.total_outstanding > 0" v-show="!wizardOn || stepIs('bayar')" class="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 p-2 text-red-700">
						<span class="text-xs font-semibold">{{ __("Outstanding Balance") }}</span>
						<span class="font-bold">{{ formatCurrency(customerBalance.total_outstanding) }}</span>
					</div>

					<!-- Invoice Summary -->
					<div
						v-show="stepIs('diskon') || stepIs('bayar')"
						class="flex min-h-0 flex-col overflow-hidden rounded-lg border border-gray-200 bg-white"
						:class="transferRows.length ? 'shrink-0' : 'flex-1'"
						data-test="payment-invoice-summary"
					>
						<!-- Header -->
						<div
							:class="[
								'px-3 border-b border-gray-200 bg-gray-50',
								isCompactMode ? 'py-1.5' : 'py-2',
							]"
						>
							<div class="flex items-center justify-between">
								<h3
									:class="[
										'text-gray-900 font-semibold text-start',
										dynamicTextSize.header,
									]"
								>
									{{ __("Invoice Summary") }}
								</h3>
								<span class="text-gray-500 text-xs text-end">{{
									items.length === 1
										? __("1 item")
										: __("{0} items", [items.length])
								}}</span>
							</div>
							<div v-if="customer" class="text-gray-600 text-xs mt-0.5 text-start">
								{{ customer?.customer_name || customer?.name || customer }}
							</div>
							<div
								v-else-if="requiresCustomerForPayment"
								class="text-amber-700 text-xs mt-0.5 text-start font-medium"
							>
								{{ __("Customer required for this payment method") }}
							</div>
						</div>

						<!-- Promotional offers & coupons (same entry points as cart — usable while paying) -->
						<div v-show="stepIs('diskon')" class="px-3 py-2 border-b border-gray-100 bg-gray-50/80 shrink-0">
							<div class="flex gap-2">
								<button
									type="button"
									@click="emit('show-offers')"
									class="relative flex-1 flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 hover:border-green-400 hover:from-green-100 hover:to-emerald-100 hover:shadow-sm transition-all min-w-0 touch-manipulation active:scale-[0.98]"
									:aria-label="__('View all available offers')"
								>
									<svg
										class="w-3.5 h-3.5 text-green-600 flex-shrink-0"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
										stroke-width="2"
									>
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"
										/>
									</svg>
									<span class="text-[11px] font-bold text-green-700">{{
										__("Offers")
									}}</span>
									<span
										v-if="appliedOfferCount > 0"
										class="bg-green-600 text-white text-[9px] font-bold rounded-full px-1.5 py-0.5 flex-shrink-0 min-w-[16px] text-center"
									>
										{{ appliedOfferCount }}
									</span>
								</button>
								<button
									type="button"
									@click="emit('show-coupon')"
									class="relative flex-1 flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg bg-gradient-to-r from-purple-50 to-violet-50 border border-purple-200 hover:border-purple-400 hover:from-purple-100 hover:to-violet-100 hover:shadow-sm transition-all min-w-0 touch-manipulation active:scale-[0.98]"
									:aria-label="__('Apply coupon or gift card')"
								>
									<svg
										class="w-3.5 h-3.5 text-purple-600 flex-shrink-0"
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path
											fill-rule="evenodd"
											d="M4 2a2 2 0 00-2 2v11a3 3 0 106 0V4a2 2 0 00-2-2H4zm1 14a1 1 0 100-2 1 1 0 000 2zm5-1.757l4.9-4.9a2 2 0 000-2.828L13.485 5.1a2 2 0 00-2.828 0L10 5.757v8.486zM16 18H9.071l6-6H16a2 2 0 012 2v2a2 2 0 01-2 2z"
											clip-rule="evenodd"
										/>
									</svg>
									<span class="text-[11px] font-bold text-purple-700">{{
										__("Coupon")
									}}</span>
								</button>
							</div>
						</div>

						<!-- Items List (scrollable, takes available space) -->
						<div
							v-if="items.length > 0"
							class="flex-1 overflow-y-auto divide-y divide-gray-100 min-h-0"
							:class="{ 'max-h-36': transferRows.length }"
						>
							<div
								v-for="(item, index) in items"
								:key="index"
								:class="[
									'px-3 py-2 flex flex-col gap-1',
									item.is_free_item ? 'bg-green-50' : 'hover:bg-gray-50',
								]"
							>
								<!-- Main Item -->
								<div class="flex items-start justify-between gap-2">
									<div class="flex-1 min-w-0 text-start">
										<div
											:class="[
												'font-medium text-sm truncate',
												item.is_free_item
													? 'text-green-700'
													: 'text-gray-900',
											]"
										>
											{{ item.item_name || item.item_code
											}}<span
												v-if="item.is_free_item"
												class="text-xs font-bold"
											>
												({{ __("Free") }})</span
											>
										</div>
										<div class="text-xs text-gray-500 mt-0.5">
											{{ formatCurrency(item.rate || item.price_list_rate) }}
											× {{ item.qty || item.quantity }}
										</div>
									</div>
									<div class="text-sm font-semibold text-gray-900 text-end">
										{{
											formatCurrency(
												item.amount ||
													(item.qty || item.quantity) *
														(item.rate || item.price_list_rate)
											)
										}}
									</div>
								</div>

								<!-- Free Item (same-item case: free qty attached to a paid item) -->
								<div
									v-if="!item.is_free_item && item?.free_qty > 0"
									class="flex justify-between items-center gap-2 bg-green-50 px-2 py-1 rounded border border-green-100"
								>
									<div class="flex-1 min-w-0 text-start">
										<div
											class="font-medium text-xs text-green-700 truncate flex items-center gap-1"
										>
											<svg
												class="w-3 h-3 flex-shrink-0"
												fill="currentColor"
												viewBox="0 0 20 20"
											>
												<path
													fill-rule="evenodd"
													d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
													clip-rule="evenodd"
												/>
											</svg>
											{{ item.item_name || item.item_code }} ({{
												__("Free")
											}})
										</div>
										<div
											class="text-[10px] text-green-600 mt-0.5 opacity-80 ps-4"
										>
											{{ item.free_qty }} {{ item.uom || item.stock_uom }}
										</div>
									</div>
									<div class="text-xs font-bold text-green-700 text-end">
										{{ formatCurrency(0) }}
									</div>
								</div>
							</div>
						</div>
						<div
							v-else
							class="flex-1 px-3 py-4 text-center text-gray-400 text-sm flex items-center justify-center"
						>
							{{ __("No items") }}
						</div>

						<!-- Amounts Breakdown -->
						<div class="border-t border-gray-200 bg-gray-50 px-3 py-2 space-y-1">
							<!-- Additional Discount Row -->
							<div
								v-if="settingsStore.allowAdditionalDiscount"
								v-show="stepIs('diskon')"
								class="pb-1.5 mb-1 border-b border-dashed border-orange-200"
							>
								<!-- Label with calculated amount -->
								<div class="flex items-center justify-between gap-2 mb-1.5">
									<div class="flex items-center gap-1.5 min-w-0">
										<svg
											class="w-3.5 h-3.5 text-orange-600 flex-shrink-0"
											fill="none"
											stroke="currentColor"
											viewBox="0 0 24 24"
										>
											<path
												stroke-linecap="round"
												stroke-linejoin="round"
												stroke-width="2"
												d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"
											/>
										</svg>
										<span class="text-xs font-medium text-orange-700">{{
											__("Additional Discount")
										}}</span>
									</div>
									<span
										v-if="localAdditionalDiscount > 0"
										class="text-xs font-bold text-red-600"
									>
										-{{ formatCurrency(calculatedAdditionalDiscount) }}
									</span>
								</div>
								<!-- Grid: 1/2 Counter Input, 1/4 Percentage, 1/4 Amount -->
								<div class="grid grid-cols-4 gap-1.5">
									<!-- Counter Input (2/4 = 1/2) -->
									<div
										class="col-span-2 flex items-center border border-orange-300 rounded-lg bg-white overflow-hidden"
									>
										<!-- Decrement Button -->
										<button
											@click="decrementDiscount"
											:disabled="localAdditionalDiscount <= 0"
											class="h-9 w-9 flex items-center justify-center text-orange-600 hover:bg-orange-50 disabled:text-gray-300 disabled:hover:bg-transparent transition-colors flex-shrink-0"
										>
											<svg
												class="w-4 h-4"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M20 12H4"
												/>
											</svg>
										</button>
										<!-- Input -->
										<input
											type="number"
											v-model.number="localAdditionalDiscount"
											@input="handleAdditionalDiscountChange"
											:placeholder="
												additionalDiscountType === 'percentage'
													? '0'
													: '0.00'
											"
											min="0"
											:max="
												additionalDiscountType === 'percentage'
													? 100
													: subtotal
											"
											step="1"
											class="flex-1 h-9 px-1 text-sm font-semibold text-center bg-transparent border-none focus:outline-none focus:ring-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
										/>
										<!-- Increment Button -->
										<button
											@click="incrementDiscount"
											class="h-9 w-9 flex items-center justify-center text-orange-600 hover:bg-orange-50 transition-colors flex-shrink-0"
										>
											<svg
												class="w-4 h-4"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M12 4v16m8-8H4"
												/>
											</svg>
										</button>
									</div>
									<!-- Percentage Button (1/4) -->
									<button
										@click="
											additionalDiscountType = 'percentage';
											handleAdditionalDiscountTypeChange();
										"
										:class="[
											'h-9 rounded-lg text-sm font-bold transition-colors',
											additionalDiscountType === 'percentage'
												? 'bg-orange-500 text-white'
												: 'bg-white text-orange-600 border border-orange-300 hover:bg-orange-50',
										]"
									>
										%
									</button>
									<!-- Amount Button (1/4) -->
									<button
										@click="
											additionalDiscountType = 'amount';
											handleAdditionalDiscountTypeChange();
										"
										:class="[
											'h-9 rounded-lg text-sm font-bold transition-colors',
											additionalDiscountType === 'amount'
												? 'bg-orange-500 text-white'
												: 'bg-white text-orange-600 border border-orange-300 hover:bg-orange-50',
										]"
									>
										{{ currencySymbol }}
									</button>
								</div>
							</div>
							<!-- Subtotal -->
							<div class="flex items-center justify-between text-sm">
								<span class="text-gray-600 text-start">{{ __("Subtotal") }}</span>
								<span class="font-medium text-gray-900 text-end">{{
									formatCurrency(subtotal)
								}}</span>
							</div>
							<!-- Tax -->
							<div
								v-if="taxAmount > 0"
								class="flex items-center justify-between text-sm"
							>
								<span class="text-gray-600 text-start">{{ __("Tax") }}</span>
								<span class="font-medium text-gray-900 text-end">{{
									formatCurrency(taxAmount)
								}}</span>
							</div>
							<!-- Discount (shows the calculated additional discount amount) -->
							<div
								v-if="discountAmount > 0"
								class="flex items-center justify-between text-sm"
							>
								<span class="text-gray-600 text-start">{{ __("Discount") }}</span>
								<span class="font-medium text-red-600 text-end"
									>-{{ formatCurrency(discountAmount) }}</span
								>
							</div>
							<!-- Invoice from a Sales Order: what the order was, what its
							     down payment already covered, and what is still owed -->
							<div
								v-if="prepaidAmount > 0"
								class="mt-1 flex flex-col gap-0.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs"
							>
								<div class="flex justify-between">
									<span class="text-gray-600">{{ __("Total Sales Order") }}</span>
									<span class="font-medium text-gray-900">{{
										formatCurrency(orderTotal || prepaidAmount + grandTotal)
									}}</span>
								</div>
								<div class="flex justify-between">
									<span class="text-gray-600">{{ __("Sudah dibayar (uang muka)") }}</span>
									<span class="font-medium text-green-700"
										>-{{ formatCurrency(prepaidAmount) }}</span
									>
								</div>
							</div>
							<!-- Grand Total -->
							<div
								class="flex items-center justify-between pt-2 mt-1 border-t border-gray-300"
							>
								<span
									:class="[
										'font-bold text-gray-900 text-start',
										isCompactMode ? 'text-sm' : 'text-base',
									]"
									>{{ prepaidAmount > 0 ? __("Kekurangan") : __("Grand Total") }}</span
								>
								<span
									:class="[
										'font-bold text-gray-900 text-end',
										dynamicTextSize.grandTotal,
									]"
									>{{ formatCurrency(grandTotal) }}</span
								>
							</div>
							<!-- Sale billed to several companies (saleSplit preview) -->
							<div
								v-if="splitGroups.length"
								class="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 text-start"
							>
								<div class="font-semibold" data-test="split-title">
									{{
										isSalesOrder
											? splitGroups.length > 1
												? __("Sales Order ini dipecah menjadi {0} Sales Order", [splitGroups.length])
												: __("Sales Order ini menjadi Sales Order {0}", [
														splitGroups[0].abbr || splitGroups[0].company,
													])
											: __("This sale becomes {0} invoices", [splitGroups.length])
									}}
								</div>
								<div class="flex flex-wrap gap-x-3">
									<span
										v-for="group in splitGroups"
										:key="group.company"
										:title="group.company"
									>
										{{ group.abbr || group.company }} ≈ {{ formatCurrency(group.amount) }}
									</span>
								</div>
								<template v-if="!fixedOrder">
									<div v-if="isSalesOrder" class="mt-0.5">
									{{
										__(
											"Stok yang kurang dipesan di company utama barang. Satu Sales Order per company, diikat satu kode grup."
										)
									}}
								</div>
								<div v-else class="mt-0.5">
									{{
										__(
											"Must be paid in full - no credit, customer credit or loyalty points."
										)
									}}
								</div>
								</template>
							</div>
							<!-- Pesanan wajib lunas: the whole order (PT + CV, tax included), plan 2026-12-16 -->
							<div
								v-if="isSalesOrder && lunas.minimal > 0"
								data-test="dp-minimal"
								:class="[
									'mt-2 rounded-lg border px-2.5 py-1.5 text-xs text-start',
									lunas.kurang > 0
										? 'border-red-200 bg-red-50 text-red-800'
										: 'border-green-200 bg-green-50 text-green-800',
								]"
							>
								{{
									__("Sales Order wajib dibayar lunas: total {0} (PT dan CV digabung).", [
										formatCurrency(lunas.minimal),
									])
								}}
								<span v-if="lunas.kurang > 0" class="font-semibold">
									{{ __("Kurang {0}.", [formatCurrency(lunas.kurang)]) }}
								</span>
								<span v-else class="font-semibold">{{ __("Sudah lunas.") }}</span>
							</div>
							<div
								v-if="codNoDp && !phoneUi"
								data-test="cod-no-dp-info"
								class="mt-2 rounded-lg border border-[#F5B969] bg-[#FFF8EC] px-2.5 py-1.5 text-start text-xs font-medium text-[#7C3A06]"
							>
								<p class="m-0">{{ codNoDpNotice }}</p>
								<p class="m-0 mt-1 font-bold">{{ codNoDpBoldNotice }}</p>
							</div>
						</div>

						<TransferRows
							v-if="transferRows.length"
							:rows="transferRows"
							:accounts="transferSetup?.rekening_mode || {}"
							:views="payRows.rowsView.value"
							:addable="transferAddable"
							:currency="currency"
							:excess="transferExcessAmount"
							:is-offline="isOffline"
							:cash-first="transferAllocation.cashFirst"
							:sender-label="customerLabel"
							@amount="onRowAmount"
							@remove="onRowRemove"
							@add="onRowAdd"
							@proof="uploadBukti"
							@field="onRowField"
						/>

						<!-- Payment Status - Two Equal Halves -->
						<div class="border-t border-gray-200">
							<div class="grid grid-cols-2 divide-x divide-gray-200">
								<!-- Paid (Left Half) -->
								<div
									:class="[
										'bg-blue-50 text-center',
										isCompactMode ? 'p-2' : 'p-3',
									]"
								>
									<div
										class="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1"
									>
										{{ __("Sudah dibayar") }}
									</div>
									<div
										:class="[
											'font-bold text-blue-600',
											dynamicTextSize.amount,
										]"
									>
										{{ formatCurrency(totalPaid) }}
									</div>
								</div>
								<!-- Remaining / Change (Right Half) -->
								<div
									v-if="remainingAmount > 0 && !applyWriteOff"
									:class="[
										'bg-orange-50 text-center',
										isCompactMode ? 'p-2' : 'p-3',
									]"
								>
									<div
										class="text-xs font-medium text-orange-600 uppercase tracking-wide mb-1"
									>
										{{ __("Kurang") }}
									</div>
									<div
										:class="[
											'font-bold text-orange-600',
											dynamicTextSize.amount,
										]"
									>
										{{ formatCurrency(remainingAmount) }}
									</div>
								</div>
								<!-- Write-off Applied -->
								<div
									v-else-if="applyWriteOff && canWriteOff"
									:class="[
										'bg-purple-50 text-center',
										isCompactMode ? 'p-2' : 'p-3',
									]"
								>
									<div
										class="text-xs font-medium text-purple-600 uppercase tracking-wide mb-1"
									>
										{{ __("Write Off") }}
									</div>
									<div
										:class="[
											'font-bold text-purple-600',
											dynamicTextSize.amount,
										]"
									>
										{{ formatCurrency(writeOffAmount) }}
									</div>
								</div>
								<div
									v-else-if="changeAmount > 0 && allowsOverpayment"
									:class="[
										'bg-green-50 text-center',
										isCompactMode ? 'p-2' : 'p-3',
									]"
								>
									<div
										class="text-xs font-medium text-green-600 uppercase tracking-wide mb-1"
									>
										{{ __("Kembalian tunai") }}
									</div>
									<div
										:class="[
											'font-bold text-green-600',
											dynamicTextSize.amount,
										]"
									>
										{{ formatCurrency(changeAmount) }}
									</div>
								</div>
								<!-- Exact Amount Warning (when overpayment not allowed) -->
								<div
									v-else-if="changeAmount > 0 && !allowsOverpayment"
									:class="[
										'bg-red-50 text-center',
										isCompactMode ? 'p-2' : 'p-3',
									]"
								>
									<div
										class="text-xs font-medium text-red-600 uppercase tracking-wide mb-1"
									>
										{{ __("Overpayment") }}
									</div>
									<div
										:class="['font-bold text-red-600', dynamicTextSize.amount]"
									>
										{{ formatCurrency(changeAmount) }}
									</div>
								</div>
								<div
									v-else
									:class="[
										'bg-green-50 flex flex-col items-center justify-center',
										isCompactMode ? 'p-2' : 'p-3',
									]"
								>
									<svg
										class="w-5 h-5 text-green-600 mb-1"
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path
											fill-rule="evenodd"
											d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
											clip-rule="evenodd"
										/>
									</svg>
									<span
										:class="['font-bold text-green-600', dynamicTextSize.body]"
										>{{ __("Fully Paid") }}</span
									>
								</div>
							</div>
						</div>

						<!-- Write-Off Toggle -->
						<div
							v-if="canWriteOff"
							class="border-t border-gray-200 px-4 py-3 bg-white"
						>
							<div class="flex items-center justify-between mb-1.5">
								<span
									class="text-xs font-medium text-gray-500 uppercase tracking-wider"
									>{{ __("Write Off") }}</span
								>
								<span class="text-xs text-gray-400"
									>{{ __("Max") }}: {{ formatCurrency(writeOffLimit) }}</span
								>
							</div>
							<div
								class="relative h-12 rounded-lg overflow-hidden select-none cursor-pointer border"
								:class="
									applyWriteOff
										? 'bg-teal-500 border-teal-500'
										: 'bg-gray-100 border-gray-200'
								"
								@click="applyWriteOff = !applyWriteOff"
								style="transition: all 0.25s ease"
							>
								<!-- Center Text -->
								<div
									class="absolute inset-0 flex items-center justify-center z-10"
								>
									<span
										class="text-base font-semibold tracking-wide"
										:class="applyWriteOff ? 'text-white' : 'text-gray-700'"
									>
										{{ formatCurrency(remainingAmount) }}
									</span>
								</div>

								<!-- Toggle Handle -->
								<div
									class="absolute top-1.5 bottom-1.5 w-11 rounded-md flex items-center justify-center z-20 bg-white border border-gray-200"
									:style="{
										left: applyWriteOff ? 'calc(100% - 3rem)' : '0.375rem',
										transition: 'left 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
										boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
									}"
								>
									<svg
										v-if="applyWriteOff"
										class="w-5 h-5 text-teal-500"
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path
											fill-rule="evenodd"
											d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
											clip-rule="evenodd"
										/>
									</svg>
									<svg
										v-else
										class="w-5 h-5 text-gray-400"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
									>
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											stroke-width="2"
											d="M9 5l7 7-7 7"
										/>
									</svg>
								</div>
							</div>
						</div>
					</div>
					<!-- Sebelumnya / Berikutnya untuk langkah selain Bayar -->
					<PaymentStepNav
						v-if="wizardOn && !stepIs('bayar')"
						class="mt-auto pt-2"
						:prev="stepNav.prev"
						:next="stepNav.next"
						:next-blocked="nextBlocked"
						:fix="fix"
						@go="goStep"
					/>
				</div>
				<!-- End Left Column -->

				<!-- Right Column (3/5): Payment Methods + Quick Amounts + Numpad -->
				<div
					v-show="!wizardOn && stepIs('bayar')"
					:class="[
						'bg-gray-50 rounded-lg border border-gray-200 flex flex-col',
						phoneUi
							? 'order-2'
							: [
									transferRows.length ? 'lg:col-span-2' : 'lg:col-span-3',
									'lg:min-h-0 lg:overflow-y-auto lg:[&>*]:shrink-0',
								],
						isSmallMobile ? 'p-1.5' : 'p-2 lg:p-3',
					]"
				>
					<!-- Payment Methods -->
					<div :class="isSmallMobile ? 'mb-1' : 'mb-1.5 lg:mb-3'">
						<div
							:class="[
								'flex items-center justify-between',
								isSmallMobile ? 'mb-0.5' : 'mb-1 lg:mb-2',
								phoneUi ? 'hidden' : '',
							]"
						>
							<div
								:class="[
									'text-start font-semibold text-gray-500 uppercase tracking-wide',
									isSmallMobile ? 'text-[10px]' : 'text-xs',
								]"
							>
								{{ __("Payment Method") }}
							</div>
							<!-- Clear All Payments Button -->
							<button
								v-if="paymentEntries.length > 0"
								@click="clearAll"
								:class="[
									'text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors',
									isSmallMobile ? 'p-1' : 'p-1.5',
								]"
								:title="__('Clear all payments')"
							>
								<svg
									:class="isSmallMobile ? 'w-4 h-4' : 'w-5 h-5'"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
									/>
								</svg>
							</button>
						</div>
						<div v-if="loadingPaymentMethods" class="flex items-center gap-2">
							<div
								:class="[
									'animate-spin rounded-full border-b-2 border-blue-500',
									isSmallMobile ? 'h-4 w-4' : 'h-5 w-5',
								]"
							></div>
							<span
								:class="['text-gray-500', isSmallMobile ? 'text-xs' : 'text-sm']"
								>{{ __("Loading...") }}</span
							>
						</div>
						<div
							v-else-if="filteredPaymentMethods.length > 0"
							:class="[
								'flex flex-wrap',
								phoneUi ? 'pay-pills' : '',
								isSmallMobile ? 'gap-1' : 'gap-1.5 lg:gap-2',
							]"
						>
							<button
								v-for="method in filteredPaymentMethods"
								:key="method.mode_of_payment"
								@pointerdown="onPaymentMethodDown(method, $event)"
								@pointerup="onPaymentMethodUp(method)"
								@pointerleave="onPaymentMethodCancel"
								@pointercancel="onPaymentMethodCancel"
								:disabled="
									isWalletPaymentMethod(method.mode_of_payment) &&
									availableWalletBalance <= 0 &&
									getMethodTotal(method.mode_of_payment) === 0
								"
								:class="[
									'inline-flex items-center rounded-lg border-2 transition-all font-medium select-none touch-none',
									isSmallMobile
										? 'gap-0.5 px-1.5 h-7 text-[10px]'
										: 'gap-1 lg:gap-2 px-2.5 lg:px-4 h-8 text-xs lg:h-11 lg:text-sm',
									lastSelectedMethod?.mode_of_payment === method.mode_of_payment
										? isWalletPaymentMethod(method.mode_of_payment)
											? 'border-amber-500 bg-amber-50 text-amber-700'
											: 'border-blue-500 bg-blue-50 text-blue-700'
										: isWalletPaymentMethod(method.mode_of_payment)
										? availableWalletBalance > 0
											? 'border-amber-300 bg-amber-50 hover:border-amber-500 hover:bg-amber-100 text-amber-700'
											: 'border-gray-200 bg-gray-100 text-gray-400 cursor-not-allowed opacity-60'
										: 'border-gray-200 bg-white hover:border-blue-400 hover:bg-blue-50 text-gray-700',
								]"
							>
								<PaymentMethodIcon
									:type="isWalletPaymentMethod(method.mode_of_payment) ? 'gift' : method.type"
									:class="isSmallMobile ? '!h-3.5 !w-3.5' : '!h-4 !w-4 lg:!h-5 lg:!w-5'"
								/>
								<span class="truncate max-w-[80px] lg:max-w-none">{{
									__(method.mode_of_payment)
								}}</span>
								<!-- Wallet Balance Badge -->
								<span
									v-if="
										isWalletPaymentMethod(method.mode_of_payment) &&
										walletInfo.wallet_enabled
									"
									:class="[
										'font-bold rounded',
										isSmallMobile
											? 'text-[8px] px-1 py-0.5'
											: 'text-[10px] px-1.5 py-0.5',
										availableWalletBalance > 0
											? 'text-amber-700 bg-amber-100'
											: 'text-gray-500 bg-gray-200',
									]"
								>
									{{ formatCurrency(availableWalletBalance) }}
									<span
										v-if="walletInfo.balance_points"
										class="ms-0.5"
									>
										({{ walletInfo.balance_points }} {{ __("pts") }})
									</span>
								</span>
								<!-- Payment Amount Badge -->
								<span
									v-if="getMethodTotal(method.mode_of_payment) > 0"
									:class="[
										'font-bold rounded',
										isSmallMobile
											? 'text-[8px] px-0.5 py-0.5'
											: 'text-xs px-1 py-0.5',
										isWalletPaymentMethod(method.mode_of_payment)
											? 'text-amber-600 bg-amber-200'
											: 'text-blue-600 bg-blue-100',
									]"
								>
									{{ phoneUi ? rupiahPhone(getMethodTotal(method.mode_of_payment)) : formatCurrency(getMethodTotal(method.mode_of_payment)) }}
								</span>
							</button>
							<!-- nextend cek bayar (D8): modes treasury must check are hidden offline -->
							<p
								v-if="hiddenPerluCek.length"
								class="w-full text-xs text-amber-700 text-start"
								data-test="perlu-cek-offline"
							>
								{{
									__(
										"{0} tidak tersedia saat offline: treasury harus mengecek uangnya dulu sebelum nota terbit.",
										[hiddenPerluCek.join(", ")]
									)
								}}
							</p>
							<p
								v-if="pickedNoAccount && !phoneUi"
								class="w-full m-0 text-xs font-medium text-red-700 text-start"
								data-test="method-refusal"
							>
								{{ pickedNoAccount }}
							</p>
							<!-- Credit Balance as Payment Method -->
							<button
								data-test="apply-customer-credit"
								v-if="
									customerCreditEnabled &&
									(remainingAvailableCredit > 0 ||
										getMethodTotal('Customer Credit') > 0)
								"
								@click="applyCustomerCredit"
								:disabled="remainingAmount === 0 || remainingAvailableCredit === 0"
								:class="[
									'inline-flex items-center rounded-lg border-2 transition-all font-medium',
									isSmallMobile
										? 'gap-0.5 px-1.5 h-7 text-[10px]'
										: 'gap-1 lg:gap-2 px-2.5 lg:px-4 h-8 text-xs lg:h-11 lg:text-sm',
									remainingAmount === 0 || remainingAvailableCredit === 0
										? 'opacity-50 cursor-not-allowed'
										: 'cursor-pointer',
									getMethodTotal('Customer Credit') > 0
										? 'border-emerald-500 bg-emerald-50 text-emerald-700'
										: 'border-emerald-300 bg-emerald-50 hover:border-emerald-500 hover:bg-emerald-100 text-emerald-700',
								]"
							>
								<PaymentMethodIcon
									type="Wallet"
									:class="isSmallMobile ? '!h-3.5 !w-3.5' : '!h-4 !w-4 lg:!h-5 lg:!w-5'"
								/>
								<span class="truncate">{{ __("Credit Balance") }}</span>
								<span
									v-if="getMethodTotal('Customer Credit') > 0"
									:class="[
										'font-bold text-emerald-600 bg-emerald-100 rounded',
										isSmallMobile
											? 'text-[8px] px-0.5 py-0.5'
											: 'text-xs px-1 py-0.5',
									]"
								>
									{{ formatCurrency(getMethodTotal("Customer Credit")) }}
								</span>
							</button>

							<!-- Receivable Accounts: pick the account that holds the unpaid balance
							     (the invoice's debit_to). Tender cash for the paid part; the rest
							     stays outstanding on this account. -->
							<template v-if="receivableAccounts.length > 0">
								<!-- Divider: a full-width line forces a wrap, then the AR accounts -->
								<div class="w-full border-t border-gray-200 my-0.5"></div>
								<button
									v-for="acc in receivableAccounts"
									:key="acc.name"
									@click="toggleReceivableAccount(acc)"
									:class="[
										'inline-flex items-center rounded-lg border-2 transition-all font-medium select-none',
										isSmallMobile
											? 'gap-0.5 px-1.5 h-7 text-[10px]'
											: 'gap-1 lg:gap-2 px-2.5 lg:px-4 h-8 text-xs lg:h-11 lg:text-sm',
										selectedReceivableAccount === acc.name
											? 'border-blue-500 bg-blue-50 text-blue-700'
											: 'border-gray-200 bg-white hover:border-blue-400 hover:bg-blue-50 text-gray-700',
									]"
								>
									<PaymentMethodIcon
										type="receipt"
										:class="isSmallMobile ? '!h-3.5 !w-3.5' : '!h-4 !w-4 lg:!h-5 lg:!w-5'"
									/>
									<span class="truncate max-w-[80px] lg:max-w-none">{{
										__(acc.account_name || acc.name)
									}}</span>
									<!-- Amount that will stay outstanding on this account -->
									<span
										v-if="selectedReceivableAccount === acc.name"
										:class="[
											'font-bold text-blue-600 bg-blue-100 rounded',
											isSmallMobile
												? 'text-[8px] px-0.5 py-0.5'
												: 'text-xs px-1 py-0.5',
										]"
									>
										{{ formatCurrency(remainingAmount) }}
									</span>
								</button>
							</template>
						</div>
						<div
							v-else
							:class="['text-gray-500', isSmallMobile ? 'text-xs' : 'text-sm']"
						>
							{{ __("No payment methods available") }}
						</div>

						<!-- Exact Amount Mode Info Banner -->
						<div
							v-if="
								isExactAmountModeActive &&
								paymentEntries.length > 0 &&
								hasNonCashPayment
							"
							:class="[
								'mt-2 p-2 rounded-lg border',
								!isExactAmountValid
									? 'bg-red-50 border-red-200'
									: 'bg-green-50 border-green-200',
							]"
						>
							<div class="flex items-center gap-2">
								<svg
									v-if="!isExactAmountValid"
									class="w-4 h-4 flex-shrink-0 text-red-500"
									fill="currentColor"
									viewBox="0 0 20 20"
								>
									<path
										fill-rule="evenodd"
										d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
										clip-rule="evenodd"
									/>
								</svg>
								<svg
									v-else
									class="w-4 h-4 flex-shrink-0 text-green-500"
									fill="currentColor"
									viewBox="0 0 20 20"
								>
									<path
										fill-rule="evenodd"
										d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
										clip-rule="evenodd"
									/>
								</svg>
								<span
									:class="[
										'text-xs font-medium',
										!isExactAmountValid ? 'text-red-700' : 'text-green-700',
									]"
								>
									{{
										!isExactAmountValid
											? __("Total must equal invoice amount")
											: __("Payment amount is correct")
									}}
								</span>
							</div>
						</div>
					</div>

					<!-- A payment just refused (one mode per Sales Order payment): said here at once,
					     not only in a toast that waits behind the others (plan 2026-11-29 D17) -->
					<p
						v-if="paymentRefusal"
						data-test="payment-refusal"
						class="mb-2 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-xs font-medium text-red-700 text-start"
					>
						{{ paymentRefusal }}
					</p>
					<!-- Quick Amounts Area (Desktop) - Consistent layout for all payment methods -->
					<div
						v-if="lastSelectedMethod && remainingAmount > 0"
						class="hidden lg:block"
						:class="isCompactMode ? 'mb-2' : 'mb-3'"
					>
						<div class="text-start text-xs font-medium text-gray-600 mb-1.5">
							{{
								isExactAmountModeActive && !isCashPaymentMethod(lastSelectedMethod)
									? __("Exact amount only")
									: __("Quick amounts for {0}", [
											__(lastSelectedMethod.mode_of_payment),
									  ])
							}}
						</div>
						<div class="grid grid-cols-4 gap-1.5">
							<button
								v-for="amount in quickAmounts"
								:key="amount"
								@click="addCustomPayment(lastSelectedMethod, amount)"
								:disabled="isQuickAmountDisabled(amount)"
								:class="[
									'font-semibold rounded-lg border-2 transition-all',
									isCompactMode ? 'px-2 py-2 text-sm' : 'px-2 py-2 text-sm',
									isQuickAmountDisabled(amount)
										? 'bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed'
										: 'bg-white border-gray-200 hover:border-blue-400 hover:bg-blue-50 text-gray-700 hover:text-blue-600',
								]"
							>
								{{ formatCurrency(amount) }}
							</button>
						</div>
					</div>
					<div
						v-else-if="
							!lastSelectedMethod &&
							remainingAmount > 0 &&
							!selectedReceivableAccount
						"
						class="hidden lg:block"
						:class="[
							'bg-blue-50 rounded-lg text-center',
							isCompactMode ? 'mb-2 p-2' : 'mb-3 p-3 lg:p-2',
						]"
					>
						<p class="text-xs text-blue-600">
							{{ __("Select a payment method to start") }}
						</p>
					</div>

					<!-- Mobile Payment Section - Dynamic & Responsive -->
					<div
						v-if="!phoneUi"
						class="lg:hidden flex flex-col"
						:class="isSmallMobile ? 'gap-1' : 'gap-1.5'"
					>
						<!-- Mobile Quick Amounts + Custom Input (consistent layout for all payment methods) -->
						<div
							v-if="lastSelectedMethod && remainingAmount > 0"
							:class="['space-y-1 flex-shrink-0', isSmallMobile ? 'mb-1' : 'mb-1.5']"
						>
							<!-- Quick Amounts Row (4 columns, responsive sizing) -->
							<div
								class="grid grid-cols-4"
								:class="isSmallMobile ? 'gap-0.5' : 'gap-1'"
							>
								<button
									v-for="amount in quickAmounts"
									:key="amount"
									@click="addCustomPayment(lastSelectedMethod, amount)"
									:disabled="isQuickAmountDisabled(amount)"
									:class="[
										'font-semibold rounded border transition-colors',
										isSmallMobile ? 'py-1 text-[10px]' : 'py-1.5 text-xs',
										isQuickAmountDisabled(amount)
											? 'bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed'
											: 'bg-white border-gray-200 text-gray-700 active:bg-blue-50 active:border-blue-400',
									]"
								>
									{{ formatCurrency(amount) }}
								</button>
							</div>

							<!-- Custom Amount Row (disabled for non-cash when exact amount mode is active) -->
							<div :class="['flex', isSmallMobile ? 'gap-0.5' : 'gap-1']">
								<div class="relative flex-1">
									<span
										:class="[
											'absolute start-2 top-1/2 -translate-y-1/2',
											isSmallMobile ? 'text-[10px]' : 'text-xs',
											isExactAmountModeActive &&
											!isCashPaymentMethod(lastSelectedMethod)
												? 'text-gray-300'
												: 'text-gray-400',
										]"
										>{{ currencySymbol }}</span
									>
									<input
										v-model="mobileCustomAmount"
										type="number"
										inputmode="decimal"
										:placeholder="
											isExactAmountModeActive &&
											!isCashPaymentMethod(lastSelectedMethod)
												? __('Exact amount only')
												: __('Custom')
										"
										min="0"
										step="0.01"
										:disabled="
											isExactAmountModeActive &&
											!isCashPaymentMethod(lastSelectedMethod)
										"
										:class="[
											'w-full border rounded focus:outline-none font-semibold',
											isSmallMobile
												? 'h-7 ps-5 pe-1.5 text-xs'
												: 'h-8 ps-6 pe-2 text-sm',
											isExactAmountModeActive &&
											!isCashPaymentMethod(lastSelectedMethod)
												? 'bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed'
												: 'bg-white border-gray-200 focus:ring-1 focus:ring-blue-500',
										]"
									/>
								</div>
								<button
									@click="addMobileCustomPayment"
									:disabled="
										(isExactAmountModeActive &&
											!isCashPaymentMethod(lastSelectedMethod)) ||
										!mobileCustomAmount ||
										mobileCustomAmount <= 0
									"
									:class="[
										'font-semibold rounded transition-all flex-shrink-0',
										isSmallMobile
											? 'h-7 px-2 text-[10px]'
											: 'h-8 px-3 text-xs',
										(isExactAmountModeActive &&
											!isCashPaymentMethod(lastSelectedMethod)) ||
										!mobileCustomAmount ||
										mobileCustomAmount <= 0
											? 'bg-gray-100 text-gray-400'
											: 'bg-blue-500 text-white active:bg-blue-600',
									]"
								>
									{{ __("Add") }}
								</button>
							</div>
						</div>

						<!-- Mobile: Select payment method prompt -->
						<div
							v-else-if="
								!lastSelectedMethod &&
								remainingAmount > 0 &&
								!selectedReceivableAccount
							"
							:class="[
								'bg-blue-50 rounded text-center',
								isSmallMobile ? 'p-1.5 mb-1' : 'p-2 mb-1.5',
							]"
						>
							<p
								:class="isSmallMobile ? 'text-[10px]' : 'text-xs'"
								class="text-blue-600"
							>
								{{ __("Select a payment method") }}
							</p>
						</div>

						<!-- Mobile Action Buttons - Always visible at bottom -->
						<div
							:class="['flex-shrink-0', isSmallMobile ? 'space-y-1' : 'space-y-1.5']"
						>
							<!-- Two buttons side by side when both needed -->
							<div
								v-if="
									lastSelectedMethod &&
									remainingAmount > 0 &&
									canPayOnAccount
								"
								class="grid grid-cols-2"
								:class="isSmallMobile ? 'gap-1' : 'gap-1.5'"
							>
								<!-- Pay Full Amount Button -->
								<button
									@click="addCustomPayment(lastSelectedMethod, remainingAmount)"
									:class="[
										'font-bold rounded-lg bg-green-500 text-white active:bg-green-600 flex items-center justify-center',
										mobileButtonSize.height,
										mobileButtonSize.text,
										mobileButtonSize.gap,
									]"
								>
									<svg
										:class="mobileButtonSize.icon"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
									>
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											stroke-width="2"
											d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
										/>
									</svg>
									<span class="truncate">{{
										formatCurrency(remainingAmount)
									}}</span>
								</button>
								<!-- Pay on Account Button -->
								<button
									@click="addCreditAccountPayment"
									:disabled="isSubmitting"
									:class="[
										'font-semibold rounded-lg flex items-center justify-center',
										isSubmitting
											? 'bg-orange-300 text-white cursor-not-allowed'
											: 'bg-orange-500 text-white active:bg-orange-600',
										mobileButtonSize.height,
										mobileButtonSize.text,
										mobileButtonSize.gap,
									]"
								>
									<svg
										v-if="isSubmitting"
										:class="mobileButtonSize.icon"
										class="animate-spin"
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
									<svg
										v-else
										:class="mobileButtonSize.icon"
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
									<span class="truncate">{{
										isSubmitting ? __("Processing...") : __("On Account")
									}}</span>
								</button>
							</div>

							<!-- Single Pay button (when no credit sale option) -->
							<button
								v-else-if="lastSelectedMethod && remainingAmount > 0"
								@click="addCustomPayment(lastSelectedMethod, remainingAmount)"
								:disabled="isSubmitting"
								:class="[
									'w-full font-bold rounded-lg flex items-center justify-center',
									isSubmitting
										? 'bg-green-300 text-white cursor-not-allowed'
										: 'bg-green-500 text-white active:bg-green-600',
									mobileButtonSize.height,
									mobileButtonSize.text,
									mobileButtonSize.gap,
								]"
							>
								<svg
									:class="mobileButtonSize.icon"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
									/>
								</svg>
								<span>{{ __("Pay") }} {{ formatCurrency(remainingAmount) }}</span>
							</button>

							<p
								v-if="orderBlockReason"
								class="w-full text-xs font-medium text-red-600 text-start"
							>
								{{ orderBlockReason }}
							</p>
							<!-- Complete Payment Button -->
							<button
								v-if="
									((remainingAmount === 0 || (applyWriteOff && canWriteOff)) &&
										totalPaid > 0) ||
									isCodUnpaid
								"
								@click="completePayment"
								:disabled="isSubmitting || !canComplete"
								:class="[
									'w-full font-bold rounded-lg flex items-center justify-center',
									isSubmitting
										? 'bg-blue-300 text-white cursor-not-allowed'
										: 'bg-blue-500 text-white active:bg-blue-600',
									mobileButtonSize.height,
									mobileButtonSize.text,
									mobileButtonSize.gap,
								]"
							>
								<svg
									v-if="isSubmitting"
									:class="mobileButtonSize.icon"
									class="animate-spin"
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
								<svg
									v-else
									:class="mobileButtonSize.icon"
									fill="currentColor"
									viewBox="0 0 20 20"
								>
									<path
										fill-rule="evenodd"
										d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
										clip-rule="evenodd"
									/>
								</svg>
								<span>{{
									isSubmitting ? __("Processing...") : paymentButtonText
								}}</span>
							</button>
						</div>
					</div>
					<!-- End Mobile Payment Section -->

					<!-- Numeric Keypad (Desktop only) -->
					<div
						:class="[
							'hidden lg:block bg-white rounded-lg border border-gray-200',
							isCompactMode ? 'p-2' : 'p-3',
						]"
					>
						<!-- Amount Display -->
						<div
							:class="[
								'bg-gray-100 rounded-lg',
								isCompactMode ? 'p-2 mb-2' : 'p-3 mb-3',
							]"
						>
							<div
								dir="ltr"
								:class="[
									'font-bold text-gray-900 text-center flex items-center justify-center gap-2',
									isCompactMode ? 'text-xl' : 'text-2xl',
								]"
							>
								<span>{{ currencySymbol }}</span>
								<span class="font-mono tracking-wider">{{
									formatTypedAmountId(numpadDisplay) || "0"
								}}</span>
							</div>
						</div>

						<!-- Keypad Grid (4 columns) -->
						<div :class="['grid grid-cols-4', isCompactMode ? 'gap-1' : 'gap-1.5']">
							<!-- Row 1: 7, 8, 9, Backspace -->
							<button
								v-for="num in ['7', '8', '9']"
								:key="num"
								@click="numpadInput(num)"
								:class="[
									dynamicNumpadSize.key,
									'text-xl font-semibold rounded-lg bg-gray-50 border-2 border-gray-200 hover:border-blue-400 hover:bg-blue-50 text-gray-800 transition-all active:scale-95',
								]"
							>
								{{ num }}
							</button>
							<button
								@click="numpadBackspace"
								:class="[
									dynamicNumpadSize.key,
									'text-lg font-semibold rounded-lg bg-red-50 border-2 border-red-200 hover:border-red-400 hover:bg-red-100 text-red-600 transition-all active:scale-95 flex items-center justify-center',
								]"
							>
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
										d="M12 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M3 12l6.414 6.414a2 2 0 001.414.586H19a2 2 0 002-2V7a2 2 0 00-2-2h-8.172a2 2 0 00-1.414.586L3 12z"
									/>
								</svg>
							</button>

							<!-- Row 2: 4, 5, 6, Clear -->
							<button
								v-for="num in ['4', '5', '6']"
								:key="num"
								@click="numpadInput(num)"
								:class="[
									dynamicNumpadSize.key,
									'text-xl font-semibold rounded-lg bg-gray-50 border-2 border-gray-200 hover:border-blue-400 hover:bg-blue-50 text-gray-800 transition-all active:scale-95',
								]"
							>
								{{ num }}
							</button>
							<button
								@click="numpadClear"
								:class="[
									dynamicNumpadSize.key,
									'text-lg font-semibold rounded-lg bg-orange-50 border-2 border-orange-200 hover:border-orange-400 hover:bg-orange-100 text-orange-600 transition-all active:scale-95',
								]"
							>
								C
							</button>

							<!-- Row 3: 1, 2, 3, Add (spans 2 rows) -->
							<button
								v-for="num in ['1', '2', '3']"
								:key="num"
								@click="numpadInput(num)"
								:class="[
									dynamicNumpadSize.key,
									'text-xl font-semibold rounded-lg bg-gray-50 border-2 border-gray-200 hover:border-blue-400 hover:bg-blue-50 text-gray-800 transition-all active:scale-95',
								]"
							>
								{{ num }}
							</button>
							<button
								@click="numpadAddPayment"
								:disabled="!numpadValue || numpadValue <= 0 || !lastSelectedMethod"
								:class="[
									dynamicNumpadSize.addBtn,
									'row-span-2 font-bold rounded-xl transition-all active:scale-95',
									transferRows.length ? 'text-base' : 'text-xl',
									!numpadValue || numpadValue <= 0 || !lastSelectedMethod
										? 'bg-gray-100 border-2 border-gray-200 text-gray-400 cursor-not-allowed'
										: 'bg-blue-600 border-2 border-blue-600 hover:bg-blue-700 text-white',
								]"
							>
								{{ __("Add") }}
							</button>

							<!-- Row 4: 00, 0, . -->
							<button
								@click="numpadInput('00')"
								:class="[
									isCompactMode ? 'h-12' : 'h-16',
									'text-2xl font-semibold rounded-xl bg-gray-50 border-2 border-gray-200 hover:border-blue-400 hover:bg-blue-50 text-gray-800 transition-all active:scale-95',
								]"
							>
								00
							</button>
							<button
								@click="numpadInput('0')"
								:class="[
									isCompactMode ? 'h-12' : 'h-16',
									'text-2xl font-semibold rounded-xl bg-gray-50 border-2 border-gray-200 hover:border-blue-400 hover:bg-blue-50 text-gray-800 transition-all active:scale-95',
								]"
							>
								0
							</button>
							<button
								@click="numpadInput('.')"
								:disabled="numpadDisplay.includes('.')"
								:class="[
									isCompactMode ? 'h-12' : 'h-16',
									'text-2xl font-semibold rounded-xl transition-all active:scale-95',
									numpadDisplay.includes('.')
										? 'bg-gray-100 border-2 border-gray-200 text-gray-400 cursor-not-allowed'
										: 'bg-gray-50 border-2 border-gray-200 hover:border-blue-400 hover:bg-blue-50 text-gray-800',
								]"
							>
								.
							</button>
						</div>
					</div>

					<!-- Why a Sales Order cannot be saved yet: said, not just disabled -->
					<p
						v-if="orderBlockReason"
						data-test="order-block-reason"
						class="hidden lg:block mt-3 text-xs font-medium text-red-600 text-start"
					>
						{{ orderBlockReason }}
					</p>
					<!-- Langkah yang masih merah: bayar ditahan, tombol membuka langkahnya -->
					<div v-if="wizardOn && blockers.length" class="space-y-1" data-test="step-blockers">
						<div
							v-for="step in blockers"
							:key="step.id"
							class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-300 bg-red-50 p-2 text-sm text-red-800"
						>
							<span>{{ __("{0} belum lengkap: {1}", [__(step.label), __(step.problem)]) }}</span>
							<button
								type="button"
								class="h-10 rounded border border-red-400 bg-white px-3 font-semibold"
								@click="goStep(step.id)"
							>
								{{ __("Buka {0}", [__(step.label)]) }}
							</button>
						</div>
					</div>
					<PaymentStepNav
						v-if="wizardOn"
						class="pb-2"
						:prev="stepNav.prev"
						:next="null"
						@go="goStep"
					/>
					<!-- Action Buttons - Below Keypad (Desktop only) -->
					<div
						:class="[
							'hidden lg:flex sticky bottom-0 bg-gray-50 items-center gap-2',
							isCompactMode ? 'pt-2' : 'pt-4',
						]"
					>
						<!-- Pay on Account Button (if credit sales enabled) -->
						<button
							data-test="pay-on-account"
							v-if="allowCreditSale"
							@click="addCreditAccountPayment"
							:disabled="!canPayOnAccount || isSubmitting"
							:class="[
								'flex-1 inline-flex items-center justify-center gap-2 transition-colors focus:outline-none',
								dynamicButtonHeight,
								'text-sm font-semibold px-4 rounded-lg',
								!canPayOnAccount || isSubmitting
									? 'bg-orange-300 text-white cursor-not-allowed'
									: 'bg-orange-500 text-white hover:bg-orange-600 active:bg-orange-700 focus-visible:ring-2 focus-visible:ring-orange-400',
							]"
						>
							<svg
								v-if="isSubmitting"
								class="w-4 h-4 animate-spin"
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
							<svg
								v-else
								class="w-4 h-4"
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
							<span>{{
								isSubmitting ? __("Processing...") : __("Bayar tempo")
							}}</span>
						</button>

						<!-- Complete/Partial Payment Button -->
						<button
							data-test="pay-complete"
							@click="completePayment"
							:disabled="!canComplete || isSubmitting"
							:class="[
								'flex-1 inline-flex items-center justify-center gap-2 transition-colors focus:outline-none',
								dynamicButtonHeight,
								'text-sm font-semibold px-5 rounded-lg',
								!canComplete || isSubmitting
									? 'bg-blue-300 text-white cursor-not-allowed'
									: 'bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800 focus-visible:ring-2 focus-visible:ring-blue-400',
							]"
						>
							<svg
								v-if="isSubmitting"
								class="w-4 h-4 animate-spin"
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
							<svg v-else class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
								<path
									fill-rule="evenodd"
									d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
									clip-rule="evenodd"
								/>
							</svg>
							<span>{{
								isSubmitting ? __("Processing...") : paymentButtonText
							}}</span>
						</button>
					</div>
				</div>
				<!-- End Right Column -->
			</div>
			<!-- End Two Column Layout -->
		</template>
	</Dialog>

	<!-- Nested Radix Dialog for overpayment confirmation -->
	<Dialog v-model="overpayConfirmVisible" :options="{ size: 'xs' }">
		<template #body>
			<div class="p-5">
				<div class="flex items-start gap-3 mb-4">
					<div
						class="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 bg-amber-50 border border-amber-200"
					>
						<svg
							class="w-5 h-5 text-amber-500"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
							/>
						</svg>
					</div>
					<div class="min-w-0">
						<h3 class="text-sm font-semibold text-gray-900">
							{{ overpayConfirmTitle }}
						</h3>
						<p class="text-sm text-gray-500 mt-1 leading-relaxed">
							{{ overpayConfirmMessage }}
						</p>
					</div>
				</div>
				<div class="flex gap-2.5 justify-end">
					<button
						@click="resolveOverpayConfirm(false)"
						class="px-4 py-1.5 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 active:bg-gray-100 transition-colors"
					>
						{{ __("Cancel") }}
					</button>
					<button
						@click="resolveOverpayConfirm(true)"
						class="px-4 py-1.5 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 transition-colors"
					>
						{{ __("Continue") }}
					</button>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import { usePOSSettingsStore } from "@/stores/posSettings";
import { usePOSCartStore } from "@/stores/posCart";
import {
	DEFAULT_CURRENCY,
	formatCurrencyId,
	formatTypedAmountId,
	getCurrencySymbol,
	roundCurrency,
} from "@/utils/currency";
import PaymentMethodIcon from "@/components/sale/PaymentMethodIcon.vue";
import { offlineWorker } from "@/utils/offline/workerClient";
import { logger } from "@/utils/logger";
import DeliveryAddressFields from "@/components/sale/DeliveryAddressFields.vue";
import DeliveryRouteSelect from "@/components/sale/DeliveryRouteSelect.vue";
import PaymentTransaksiFields from "@/components/sale/PaymentTransaksiFields.vue";
import { Dialog, createResource, call } from "frappe-ui";
import { reactive, computed, ref, watch, nextTick, onBeforeUnmount } from "vue";
import { useToast } from "@/composables/useToast";
import { useLongPress } from "@/composables/useLongPress";
import { usePaymentNumpad } from "@/composables/usePaymentNumpad";
import { useResponsivePayment } from "@/composables/useResponsivePayment";
import { useQuickAmounts } from "@/composables/useQuickAmounts";
import MobilePaymentPanel from "@/components/mobile/MobilePaymentPanel.vue";
import { useBusy } from "@/composables/useBusy";
import { haptic } from "@/composables/useHaptics";
import { isMobileUiActive } from "@/composables/useMotion";
import { usePOSUIStore } from "@/stores/posUI";
import { rupiah } from "@/components/mobile/paymentKeypad";
import { mixedTransferCashPriority, transferByCompany } from "@/utils/saleSplit";
import {
	deliveryTransferRows,
	modeCompanies,
	transferDestinations,
	uploadTransferProof,
} from "@/utils/transfer";
import TransferRows from "@/components/sale/TransferRows.vue";
import PaymentStepBar from "@/components/sale/PaymentStepBar.vue";
import PaymentStepNav from "@/components/sale/PaymentStepNav.vue";
import PaymentBayar from "@/components/sale/PaymentBayar.vue";
import { usePayRows } from "@/composables/usePayRows";
import { cekTreasury, pindahTunai } from "@/utils/payPanel";
import {
	entriesPayload,
	newRow,
	removeRow,
	seedRows,
	setRowAmount,
	totalsByMode,
	transferExcess,
} from "@/utils/transferRows";
import {
	blockingSteps,
	buildSteps,
	firstOpenStep,
	keepActive,
	fixHint,
	neighbours,
	validateTransaction,
} from "@/utils/paymentSteps";
import { localIso } from "@/utils/tanggal";
import { bayarLunas, modeTersedia, offlineBlockReason } from "@/utils/cekBayar";

const log = logger.create("PaymentDialog");
const settingsStore = usePOSSettingsStore();
const cartStore = usePOSCartStore();

// The companies the sale is billed to: the cart's split, or the saved Sales Orders being paid
const basketSplit = computed(() =>
	props.saleGroups
		? { groups: props.saleGroups, company: props.company || props.saleGroups[0]?.company }
		: cartStore.saleSplit
);

// Companies the sale is billed to, when it is not just the session's own
const splitGroups = computed(() => {
	const { groups, company } = basketSplit.value;
	return groups.length > 1 || groups[0]?.company !== company ? groups : [];
});
const { showWarning, showInfo } = useToast();

const props = defineProps({
	modelValue: Boolean,
	/** Sales Person of a loaded SPG order (nextend POS Order): fixed, not changeable */
	/** Direct sale: SPG picked in the cart ({ sales_person, sales_person_name }) */
	directSalesPerson: {
		type: Object,
		default: null,
	},
	lockedSalesPerson: {
		type: String,
		default: null,
	},
	grandTotal: {
		type: Number,
		default: 0,
	},
	subtotal: {
		type: Number,
		default: 0,
	},
	posProfile: String,
	orderedTransferBills: { type: Array, default: null },
	/** Sales Orders already saved ({company, abbr, amount}, tax included): used instead of the cart */
	saleGroups: { type: Array, default: null },
	/**
	 * Paying a Sales Order the Kepala Toko saved ({ deliveryDate, poNo }): both are shown
	 * read-only, and cash and transfer may be combined.
	 */
	fixedOrder: { type: Object, default: null },
	currency: {
		type: String,
		default: DEFAULT_CURRENCY,
	},
	isOffline: {
		type: Boolean,
		default: false,
	},
	allowPartialPayment: {
		type: Boolean,
		default: false,
	},
	allowCreditSale: {
		type: Boolean,
		default: false,
	},
	allowCustomerCreditPayment: {
		type: Boolean,
		default: false,
	},
	/** nextend Pengiriman: offer Dikirim / Bayar di Tempat - a new sale only, not a payment on an old nota */
	allowDelivery: {
		type: Boolean,
		default: false,
	},
	/** Pesanan COD dari dialog pengiriman SO: sisa tagihan ditagih sopir, boleh tanpa pembayaran kasir. */
	codOrder: {
		type: Boolean,
		default: false,
	},
	/** nextend Pengiriman: Dikirim as the SPG of the loaded order chose it ({ alamat, catatan }) - the cashier may change it */
	orderDelivery: {
		type: Object,
		default: null,
	},
	orderFaktur: Object,
	customer: {
		type: [String, Object],
		default: null,
	},
	items: {
		type: Array,
		default: () => [],
	},
	taxAmount: {
		type: Number,
		default: 0,
	},
	discountAmount: {
		type: Number,
		default: 0,
	},
	company: {
		type: String,
		default: "",
	},
	additionalDiscount: {
		type: Number,
		default: 0,
	},
	targetDoctype: {
		type: String,
		default: "Sales Invoice",
	},
	/** Show the Nota / Pesanan choice; the parent owns the value (v-model:target-doctype). */
	allowDoctypeSwitch: {
		type: Boolean,
		default: false,
	},
	/** Down payment already received on the Sales Orders this invoice bills. */
	prepaidAmount: {
		type: Number,
		default: 0,
	},
	/** Total of those Sales Orders; grandTotal is then only what is still owed. */
	orderTotal: {
		type: Number,
		default: 0,
	},
	/** Show the switch but keep it on this doctype (a nota made from a Sales Order). */
	lockedDoctype: {
		type: String,
		default: "",
	},
	/** Why the doctype is locked, in words a cashier can read to the customer. */
	lockedReason: {
		type: String,
		default: "",
	},
	/** One mode of payment per payment, as for a Sales Order (a Sales Order delivery). */
	singleModeOfPayment: {
		type: Boolean,
		default: false,
	},
	isSubmitting: {
		type: Boolean,
		default: false,
	},
	writeOffLimit: {
		type: Number,
		default: 0,
	},
	allowWriteOff: {
		type: Boolean,
		default: false,
	},
	/** Count of pricing rules / offers currently applied (for badge). */
	appliedOfferCount: {
		type: Number,
		default: 0,
	},
});

const emit = defineEmits([
	"update:modelValue",
	"payment-completed",
	"update-additional-discount",
	"show-offers",
	"show-coupon",
	"update:targetDoctype",
]);

const doctypeOptions = [
	{ value: "Sales Invoice", label: __("Sales Invoice"), hint: __("Barang dibawa sekarang") },
	{ value: "Sales Order", label: __("Sales Order"), hint: __("Diambil/dikirim nanti") },
];

const show = computed({
	get: () => props.modelValue,
	set: (val) => emit("update:modelValue", val),
});

const paymentMethods = ref([]);
const loadingPaymentMethods = ref(false);
const lastSelectedMethod = ref(null);
// "Pay on Receivable Account": AR accounts offered as payment options. Selecting one makes
// it the single active payment way (like Cash); the amount allocated to it becomes the
// invoice outstanding on that account (its debit_to).
const receivableAccounts = ref([]);
const selectedReceivableAccount = ref("");
const customAmount = ref("");
const paymentEntries = ref([]);
const customerCredit = ref([]);
const customerBalance = ref({
	total_outstanding: 0,
	total_credit: 0,
	net_balance: 0,
});
const loadingCredit = ref(false);

// Wallet state
const walletInfo = ref({
	wallet_enabled: false,
	wallet_exists: false,
	wallet_balance: 0,
	wallet_name: null,
	balance_points: 0,
	magento_loyalty: false,
});
const loadingWallet = ref(false);
const walletPaymentMethods = ref(new Set()); // Set of mode_of_payment names that are wallet payments

// Delivery date for Sales Orders
const deliveryDate = ref("");
// Local date, recomputed while the dialog is open: a UTC date (or one fixed when the page
// loaded) falls behind the server's transaction date after midnight.
const today = ref(localIso());
let todayTimer = null;
function refreshToday() {
	today.value = localIso();
}
const isSalesOrder = computed(() => props.targetDoctype === "Sales Order");
// Switching inside the open dialog: an order needs a delivery date, a nota does not.
watch(isSalesOrder, (order) => {
	deliveryDate.value = order ? today.value : "";
	if (order) dikirim.value = false;
});

// Use responsive payment composable for viewport tracking and dynamic sizing
const {
	dynamicDialogSize,
	isMobileView,
	dialogContentMaxHeight,
	dynamicLeftColumnHeight,
	isCompactMode,
	isSmallMobile,
	dynamicGap,
	dynamicTextSize,
	dynamicButtonHeight,
	mobileButtonSize,
	dynamicNumpadSize,
} = useResponsivePayment();

// Handle Enter key from numpad keyboard input
function handleNumpadEnter(value) {
	if (value > 0 && lastSelectedMethod.value) {
		numpadAddPayment();
	} else if (remainingAmount.value === 0 && totalPaid.value > 0 && canComplete.value) {
		// If fully paid and can complete, trigger complete payment
		completePayment();
	}
}

// Use numpad composable for keypad input handling with keyboard support
const { numpadDisplay, numpadValue, numpadInput, numpadBackspace, numpadClear, setNumpadValue } =
	usePaymentNumpad({
		isEnabled: computed(() => props.modelValue), // Only enabled when dialog is open
		onEnter: handleNumpadEnter,
	});

// Mobile custom amount state
const mobileCustomAmount = ref("");

function addMobileCustomPayment() {
	const amount = Number.parseFloat(mobileCustomAmount.value);
	if (amount > 0 && lastSelectedMethod.value) {
		addCustomPayment(lastSelectedMethod.value, amount);
		mobileCustomAmount.value = "";
	}
}

function numpadAddPayment() {
	if (numpadValue.value > 0 && lastSelectedMethod.value) {
		addCustomPayment(lastSelectedMethod.value, numpadValue.value);
		numpadClear();
	}
}

// Additional discount state
const localAdditionalDiscount = ref(0);
// Initialize discount type from settings (default to percentage if enabled, otherwise amount)
const additionalDiscountType = ref(settingsStore.usePercentageDiscount ? "percentage" : "amount");

const paymentMethodsResource = createResource({
	url: "pos_next.api.pos_profile.get_payment_methods",
	makeParams() {
		return {
			pos_profile: props.posProfile,
		};
	},
	auto: false,
	onSuccess(data) {
		paymentMethods.value = data?.message || data || [];
		// Set first method as last selected for quick amounts
		if (paymentMethods.value.length > 0) {
			const defaultMethod = paymentMethods.value.find((m) => m.default);
			lastSelectedMethod.value = defaultMethod || paymentMethods.value[0];
		}
		// Identify wallet payment methods
		identifyWalletPaymentMethods();
	},
});

// Receivable accounts for "Pay on Receivable Account" (empty unless credit sales enabled)
const receivableAccountsResource = createResource({
	url: "pos_next.api.pos_profile.get_receivable_accounts",
	makeParams() {
		return {
			pos_profile: props.posProfile,
		};
	},
	auto: false,
	onSuccess(data) {
		receivableAccounts.value = data?.message || data || [];
	},
});

const customerCreditResource = createResource({
	url: "pos_next.api.credit_sales.get_available_credit",
	makeParams() {
		const customerName = props.customer?.name || props.customer;
		log.debug("[PaymentDialog] Fetching credit for customer:", customerName);
		return {
			customer: customerName,
			company: props.company,
			pos_profile: props.posProfile,
		};
	},
	auto: false,
	onSuccess(data) {
		log.debug("[PaymentDialog] Customer credit loaded:", data);
		customerCredit.value = data || [];
		// Note: loadingCredit is managed by customerBalanceResource since it provides the net_balance for UI
		log.debug("[PaymentDialog] Total available credit:", totalAvailableCredit.value);
	},
	onError(error) {
		log.error("[PaymentDialog] Error loading customer credit:", error);
		customerCredit.value = [];
		// Note: loadingCredit is managed by customerBalanceResource since it provides the net_balance for UI
	},
});

const customerBalanceResource = createResource({
	url: "pos_next.api.credit_sales.get_customer_balance",
	makeParams() {
		const customerName = props.customer?.name || props.customer;
		log.debug("[PaymentDialog] Fetching balance for customer:", customerName);
		return {
			customer: customerName,
			company: props.company,
		};
	},
	auto: false,
	onSuccess(data) {
		log.debug("[PaymentDialog] Customer balance loaded:", data);
		customerBalance.value = data || {
			total_outstanding: 0,
			total_credit: 0,
			net_balance: 0,
		};
		log.debug("[PaymentDialog] Net balance:", customerBalance.value.net_balance);
		loadingCredit.value = false;
	},
	onError(error) {
		log.error("[PaymentDialog] Error loading customer balance:", error);
		customerBalance.value = {
			total_outstanding: 0,
			total_credit: 0,
			net_balance: 0,
		};
		loadingCredit.value = false;
	},
});

// Wallet resource
const walletInfoResource = createResource({
	url: "pos_next.api.wallet.get_wallet_info",
	makeParams() {
		const customerName = props.customer?.name || props.customer;
		log.debug("[PaymentDialog] Fetching wallet info for customer:", customerName);
		return {
			customer: customerName,
			company: props.company,
			pos_profile: props.posProfile,
		};
	},
	auto: false,
	onSuccess(data) {
		log.debug("[PaymentDialog] Wallet info loaded:", data);
		walletInfo.value = data || {
			wallet_enabled: false,
			wallet_exists: false,
			wallet_balance: 0,
			wallet_name: null,
			balance_points: 0,
			magento_loyalty: false,
		};
		loadingWallet.value = false;
	},
	onError(error) {
		log.error("[PaymentDialog] Error loading wallet info:", error);
		walletInfo.value = {
			wallet_enabled: false,
			wallet_exists: false,
			wallet_balance: 0,
			wallet_name: null,
		};
		loadingWallet.value = false;
	},
});

// Identify which payment methods are wallet payments (batch query)
async function identifyWalletPaymentMethods() {
	walletPaymentMethods.value = new Set();

	if (paymentMethods.value.length === 0) return;

	try {
		// Single batch API call instead of N individual calls
		const methodNames = paymentMethods.value.map((m) => m.mode_of_payment);
		const result = await call("pos_next.api.pos_profile.get_wallet_payment_flags", {
			methods: methodNames,
		});

		if (result) {
			for (const [methodName, isWallet] of Object.entries(result)) {
				if (isWallet) {
					walletPaymentMethods.value.add(methodName);
					log.debug("[PaymentDialog] Wallet payment method identified:", methodName);
				}
			}
		}
	} catch (error) {
		log.error("[PaymentDialog] Error checking wallet payment methods:", error);
	}
}

// Check if a payment method is a wallet payment
function isWalletPaymentMethod(methodName) {
	return walletPaymentMethods.value.has(methodName);
}

// Check if a payment method is a cash payment (allows overpayment/change)
function isCashPaymentMethod(method) {
	if (!method) return false;
	// Check by account_type first (most reliable - from linked Account)
	const accountType = (method.account_type || "").toLowerCase();
	if (accountType === "cash") return true;
	// Fallback to Mode of Payment type
	const type = (method.type || "").toLowerCase();
	if (type === "cash") return true;
	// Check by mode_of_payment name as fallback
	const name = (method.mode_of_payment || "").toLowerCase();
	return name.includes("cash") || name.includes("نقد") || name.includes("نقدي");
}

// Check if a payment method posts to a Receivable account (requires customer)
function isReceivablePaymentMethod(method) {
	if (!method) return false;
	return (method.account_type || "").toLowerCase() === "receivable";
}

function getCustomerName() {
	if (!props.customer) return "";
	if (typeof props.customer === "string") return props.customer;
	return props.customer?.name || props.customer?.customer_name || "";
}

const requiresCustomerForPayment = computed(() => {
	if (selectedReceivableAccount.value) return true;
	return paymentEntries.value.some((entry) => {
		const method = paymentMethods.value.find(
			(m) => m.mode_of_payment === entry.mode_of_payment,
		);
		return isReceivablePaymentMethod(method);
	});
});

const hasCustomerForPayment = computed(() => !!getCustomerName());

// Get available wallet balance for payment (considering already added wallet payments)
const availableWalletBalance = computed(() => {
	const totalWalletPayments = paymentEntries.value
		.filter((p) => isWalletPaymentMethod(p.mode_of_payment))
		.reduce((sum, p) => sum + (p.amount || 0), 0);
	return Math.max(0, walletInfo.value.wallet_balance - totalWalletPayments);
});

// Filter payment methods - hide wallet methods when loyalty is not enabled
const filteredPaymentMethods = computed(() => {
	return modeTersedia(paymentMethods.value, perluCekModes.value, props.isOffline).filter((method) => {
		// If it's a wallet payment method, only show when loyalty/wallet is enabled
		if (isWalletPaymentMethod(method.mode_of_payment)) {
			return walletInfo.value.wallet_enabled;
		}
		return true;
	});
});

// Sales Persons state
const salesPersons = ref([]);
const selectedSalesPersons = ref([]);
const salesPersonSearch = ref("");
const loadingSalesPersons = ref(false);
const salesPersonDropdownOpen = ref(false);
const salesPersonDropdownRef = ref(null);

const salesPersonsResource = createResource({
	url: "pos_next.api.pos_profile.get_sales_persons",
	makeParams() {
		return {
			pos_profile: props.posProfile,
		};
	},
	auto: false,
	onSuccess(data) {
		log.debug("[PaymentDialog] Sales persons loaded:", data);
		const persons = data?.message || data || [];
		salesPersons.value = persons;
		loadingSalesPersons.value = false;
		// Cache for offline use
		if (persons.length > 0 && props.posProfile) {
			const personsWithProfile = persons.map((p) => ({
				...p,
				pos_profile: props.posProfile,
			}));
			offlineWorker.cacheSalesPersons(personsWithProfile).catch(() => {});
		}
	},
	onError(error) {
		log.error("[PaymentDialog] Error loading sales persons:", error);
		salesPersons.value = [];
		loadingSalesPersons.value = false;
	},
});

// Computed: Available sales persons (exclude already selected, filter by search)
const availableSalesPersons = computed(() => {
	const selectedIds = selectedSalesPersons.value.map((p) => p.sales_person);
	const searchLower = (salesPersonSearch.value || "").toLowerCase();

	return salesPersons.value
		.filter((person) => {
			// Exclude already selected
			if (selectedIds.includes(person.name)) {
				return false;
			}
			// Filter by search term if provided
			if (searchLower) {
				const name = (person.sales_person_name || person.name || "").toLowerCase();
				return name.includes(searchLower);
			}
			return true;
		})
		.slice(0, 10); // Limit to 10 results for performance
});

// Computed: Total allocation percentage
const totalSalesAllocation = computed(() => {
	return selectedSalesPersons.value.reduce((sum, p) => sum + (p.allocated_percentage || 0), 0);
});

// nextend: a sales person is optional (a direct sale may have none); an SPG
// order is always credited to its SPG - locked below, enforced by the server.
// Upstream required one whenever the feature was enabled and online.
const isSalesPersonValid = computed(() => true);

// Helper functions for sales persons
function addSalesPerson(person) {
	if (props.lockedSalesPerson) return;
	// For Single mode, replace the existing selection with 100%
	if (settingsStore.isSingleSalesPerson) {
		selectedSalesPersons.value = [
			{
				sales_person: person.name,
				sales_person_name: person.sales_person_name || person.name,
				allocated_percentage: 100,
				commission_rate: person.commission_rate,
			},
		];
		// Close dropdown after single selection
		salesPersonSearch.value = "";
		salesPersonDropdownOpen.value = false;
	} else {
		// For Multiple mode, add to the list and redistribute evenly
		selectedSalesPersons.value.push({
			sales_person: person.name,
			sales_person_name: person.sales_person_name || person.name,
			allocated_percentage: 0, // Will be recalculated
			commission_rate: person.commission_rate,
		});
		// Redistribute commission evenly among all selected
		redistributeCommission();
		// Keep dropdown open for multiple selection, just clear search
		salesPersonSearch.value = "";
		// Keep dropdown open so user can continue selecting
	}
}

function removeSalesPerson(personName) {
	if (props.lockedSalesPerson) return;
	const index = selectedSalesPersons.value.findIndex((p) => p.sales_person === personName);
	if (index > -1) {
		selectedSalesPersons.value.splice(index, 1);
		// Redistribute commission among remaining
		if (selectedSalesPersons.value.length > 0) {
			redistributeCommission();
		}
	}
}

function clearSalesPersons() {
	if (props.lockedSalesPerson) return;
	selectedSalesPersons.value = [];
	salesPersonSearch.value = "";
}

// Force re-fetch sales persons — from server when online, from cache when offline
async function refreshSalesPersons() {
	if (loadingSalesPersons.value) return;
	loadingSalesPersons.value = true;
	if (props.isOffline) {
		try {
			const cached = await offlineWorker.getCachedSalesPersons(props.posProfile);
			salesPersons.value = cached || [];
		} catch {
			salesPersons.value = [];
		}
		loadingSalesPersons.value = false;
	} else {
		salesPersonsResource.fetch();
	}
}

// Auto-retry fetch when dropdown opens and list is empty
function onSalesPersonFocus() {
	salesPersonDropdownOpen.value = true;
	// If list is empty and not loading, re-fetch as a safety net
	if (salesPersons.value.length === 0 && !loadingSalesPersons.value && props.posProfile) {
		refreshSalesPersons();
	}
}

// Redistribute commission evenly among all selected sales persons
function redistributeCommission() {
	const count = selectedSalesPersons.value.length;
	if (count === 0) return;

	const evenShare = 100 / count;
	selectedSalesPersons.value.forEach((person) => {
		person.allocated_percentage = evenShare;
	});
}

// Handle blur event for dropdown
function handleSalesPersonBlur() {
	// Delay closing to allow click events on dropdown items
	setTimeout(() => {
		salesPersonDropdownOpen.value = false;
	}, 150);
}

// Load payment methods - from cache if offline, from server if online
async function loadPaymentMethods() {
	// Guard: Don't load if posProfile is not set or already loading
	if (!props.posProfile) {
		log.warn("PaymentDialog: Cannot load payment methods - posProfile is not set");
		return;
	}

	// Skip if already loading or already loaded for this profile
	if (loadingPaymentMethods.value) {
		return;
	}

	loadingPaymentMethods.value = true;

	try {
		if (props.isOffline) {
			// Load from cache when offline using worker
			const cached = await offlineWorker.getCachedPaymentMethods(props.posProfile);
			if (cached && cached.length > 0) {
				paymentMethods.value = cached;
				if (paymentMethods.value.length > 0) {
					const defaultMethod = paymentMethods.value.find((m) => m.default);
					lastSelectedMethod.value = defaultMethod || paymentMethods.value[0];
				}
			}
		} else {
			// Load from server when online
			await paymentMethodsResource.fetch();
			// Receivable accounts for "Pay on Receivable Account" (online only)
			receivableAccountsResource.fetch();
		}
	} catch (error) {
		log.error("Error loading payment methods:", error);
	} finally {
		loadingPaymentMethods.value = false;
	}
}

// Currency symbol for display
const currencySymbol = computed(() => getCurrencySymbol(props.currency));

const totalPaid = computed(() => {
	const sum = paymentEntries.value.reduce((sum, entry) => sum + (entry.amount || 0), 0);
	return roundCurrency(sum);
});

// Customer credit payment is enabled if either:
// - allowCreditSale is enabled (allows going into debt AND using credit)
// - allowCustomerCreditPayment is enabled (only allows using positive credit)
const customerCreditEnabled = computed(
	() => !props.isOffline && !isSalesOrder.value && (props.allowCreditSale || props.allowCustomerCreditPayment)
);

const totalAvailableCredit = computed(() =>
	roundCurrency(customerCredit.value.reduce((sum, source) => sum + Number(source.available_credit || 0), 0))
);
const canPayOnAccount = computed(
	() => props.allowCreditSale && remainingAmount.value > 0 &&
		(!paymentEntries.value.length || paymentEntries.value.some((entry) => entry.is_customer_credit))
);

// Remaining credit after deducting what's already been applied as payment
const remainingAvailableCredit = computed(() => {
	const usedCredit = getMethodTotal("Customer Credit");
	const remaining = totalAvailableCredit.value - usedCredit;
	return remaining > 0 ? roundCurrency(remaining) : 0;
});

// Calculate the actual discount amount based on type (percentage or fixed amount)
const calculatedAdditionalDiscount = computed(() => {
	if (additionalDiscountType.value === "percentage") {
		return roundCurrency((props.subtotal * localAdditionalDiscount.value) / 100);
	}
	return roundCurrency(localAdditionalDiscount.value);
});

const remainingAmount = computed(() => {
	const remaining = roundCurrency(props.grandTotal) - totalPaid.value;
	return remaining > 0 ? roundCurrency(remaining) : 0;
});

const changeAmount = computed(() => {
	const change = totalPaid.value - roundCurrency(props.grandTotal);
	return change > 0 ? roundCurrency(change) : 0;
});

// ===========================================
// Sales Order is paid in full (nextend POS Terpadu PT/CV, plan 2026-12-16)
// ===========================================
// What the customer pays now, change excluded. The server splits it over the PT
// and CV orders by each order's own total, so the cashier enters no split.
const dpTotal = computed(() => roundCurrency(totalPaid.value - changeAmount.value));
// One mode of payment per payment: a Sales Order and its deliveries (plan 2026-11-29 D6)
// A Kepala Toko's Sales Order is the exception: cash and transfer together
const oneModeOnly = computed(
	() => (isSalesOrder.value && !props.fixedOrder) || props.singleModeOfPayment
);
// Why the last payment was not added; cleared once the payments change
const paymentRefusal = ref("");
watch(
	() => paymentEntries.value.map((e) => [e.mode_of_payment, e.amount]).join(","),
	() => {
		paymentRefusal.value = "";
	}
);
// Why the Sales Order cannot be saved yet, worded so the cashier can tell the customer
// nextend cek bayar (D8): a sale that does not reach the server cannot wait for treasury.
// Old cached setups have no perlu_cek: every transfer mode needs the check.
const perluCekModes = computed(
	() => transferSetup.value?.perlu_cek ?? transferSetup.value?.modes ?? []
);
const hiddenPerluCek = computed(() =>
	props.isOffline
		? paymentMethods.value
				.map((m) => m.mode_of_payment)
				.filter((mode) => perluCekModes.value.includes(mode))
		: []
);

// The server books a mixed payment only when every non-cash part names its account
const unroutedMixReason = computed(() => {
	const paid = paymentEntries.value.filter((e) => (e.amount || 0) > 0);
	if (paid.length < 2) return null;
	const loose = paid.find((entry) => {
		const method = paymentMethods.value.find((m) => m.mode_of_payment === entry.mode_of_payment);
		return !isCashPaymentMethod(method) && !routedModeList.value.includes(entry.mode_of_payment);
	});
	if (!loose) return null;
	return __(
		"{0} tidak bisa digabung dengan cara bayar lain karena belum ada rekening tujuannya. Hapus {0}, atau bayar seluruhnya dengan {0}.",
		[loose.mode_of_payment]
	);
});

const orderBlockReason = computed(() => {
	if (destinationReason.value) return destinationReason.value;
	const offlineReason = offlineBlockReason(paymentEntries.value, perluCekModes.value, props.isOffline);
	if (offlineReason) return offlineReason;
	if (!oneModeOnly.value) {
		// A saved Sales Order paid with cash and transfer is still paid in full
		if (!props.fixedOrder) return null;
		return unroutedMixReason.value || lunas.value.reason || null;
	}
	const modes = new Set(
		paymentEntries.value.filter((e) => (e.amount || 0) > 0).map((e) => e.mode_of_payment)
	);
	if (modes.size > 1) {
		return __(
			"Satu pembayaran Sales Order hanya satu metode bayar. Hapus salah satu."
		);
	}
	// Pesanan wajib lunas; the server refuses it too, with the same numbers.
	if (isSalesOrder.value && lunas.value.reason) return lunas.value.reason;
	return null;
});

// ===========================================
// Write-Off Logic
// When enabled, allows small remaining amounts to be written off
// ===========================================

// Check if write-off is possible for the current remaining amount
const canWriteOff = computed(() => {
	// Write-off is only possible if:
	// 1. Write-off is allowed (setting enabled and limit > 0)
	// 2. There is a remaining amount to write off
	// 3. Remaining amount is within the write-off limit
	// 4. There is at least one payment entry
	return (
		props.allowWriteOff &&
		props.writeOffLimit > 0 &&
		remainingAmount.value > 0 &&
		remainingAmount.value <= props.writeOffLimit &&
		paymentEntries.value.length > 0
	);
});

// State to track if user wants to write off
const applyWriteOff = ref(false);

// Slide track ref for write-off slider
const slideTrack = ref(null);

// Slide position (0-100%)
const slidePosition = ref(0);
const isDragging = ref(false);

// Watch applyWriteOff to sync with slidePosition
watch(applyWriteOff, (newVal) => {
	if (!isDragging.value) {
		slidePosition.value = newVal ? 100 : 0;
	}
});

// Smooth slide to activate write-off
const startSlide = (e) => {
	e.preventDefault();
	const track = slideTrack.value;
	if (!track) return;

	isDragging.value = true;
	const rect = track.getBoundingClientRect();
	const trackWidth = rect.width;
	const handleWidth = 48; // w-12 = 3rem = 48px

	const getX = (event) => {
		if (event.touches && event.touches.length > 0) {
			return event.touches[0].clientX - rect.left;
		}
		return event.clientX - rect.left;
	};

	const startX = getX(e);
	const startPosition = slidePosition.value;

	const onMove = (event) => {
		event.preventDefault();
		const currentX = event.touches
			? event.touches[0].clientX - rect.left
			: event.clientX - rect.left;
		const deltaX = currentX - startX;
		const deltaPercent = (deltaX / (trackWidth - handleWidth)) * 100;

		let newPosition = startPosition + deltaPercent;
		newPosition = Math.max(0, Math.min(100, newPosition));
		slidePosition.value = newPosition;
	};

	const onEnd = () => {
		isDragging.value = false;

		// Snap to activated or deactivated based on threshold
		if (slidePosition.value > 40) {
			slidePosition.value = 100;
			applyWriteOff.value = true;
		} else {
			slidePosition.value = 0;
			applyWriteOff.value = false;
		}

		document.removeEventListener("mousemove", onMove);
		document.removeEventListener("mouseup", onEnd);
		document.removeEventListener("touchmove", onMove);
		document.removeEventListener("touchend", onEnd);
	};

	document.addEventListener("mousemove", onMove);
	document.addEventListener("mouseup", onEnd);
	document.addEventListener("touchmove", onMove, { passive: false });
	document.addEventListener("touchend", onEnd);
};

// The amount to be written off (0 if not applying write-off)
const writeOffAmount = computed(() => {
	if (canWriteOff.value && applyWriteOff.value) {
		return remainingAmount.value;
	}
	return 0;
});

// Effective remaining amount after write-off
const effectiveRemainingAmount = computed(() => {
	if (applyWriteOff.value && canWriteOff.value) {
		return 0;
	}
	return remainingAmount.value;
});

// ===========================================
// Exact Amount Validation Logic
// When useExactAmount is enabled:
// - Cash only: allows overpayment (change)
// - Non-cash only: must be exact amount
// - Mixed (cash + non-cash): must be exact total
// ===========================================

// Check if exact amount mode is active
// Note: Backend validation in POS Settings already prevents enabling use_exact_amount
// together with allow_credit_sale or allow_partial_payment
const isExactAmountModeActive = computed(() => {
	return settingsStore.useExactAmount;
});

// Check if payment entries contain any cash payments
const hasCashPayment = computed(() => {
	return paymentEntries.value.some((entry) => {
		const method = paymentMethods.value.find(
			(m) => m.mode_of_payment === entry.mode_of_payment
		);
		return isCashPaymentMethod(method);
	});
});

// Check if payment entries contain any non-cash payments
const hasNonCashPayment = computed(() => {
	return paymentEntries.value.some((entry) => {
		const method = paymentMethods.value.find(
			(m) => m.mode_of_payment === entry.mode_of_payment
		);
		return method && !isCashPaymentMethod(method) && !entry.is_customer_credit;
	});
});

// Check if current payment scenario allows overpayment (change)
const allowsOverpayment = computed(() => {
	// If exact amount mode is not active, allow overpayment
	if (!isExactAmountModeActive.value) return true;

	// If no payments yet, default to allowing overpayment
	if (paymentEntries.value.length === 0) return true;

	// Cash only: allows overpayment
	if (hasCashPayment.value && !hasNonCashPayment.value) return true;

	// A transfer to a company account may be higher; other non-cash must be exact
	return routedPaid.value > 0;
});

const routedPaid = computed(() =>
	paymentEntries.value
		.filter((e) => !e.is_customer_credit && routedModeList.value.includes(e.mode_of_payment))
		.reduce((sum, e) => sum + (e.amount || 0), 0)
);

// Check if current payment is valid according to exact amount rules
const isExactAmountValid = computed(() => {
	if (!isExactAmountModeActive.value) return true;

	// If no payments, it's valid (nothing to validate yet)
	if (paymentEntries.value.length === 0) return true;

	// Cash only: always valid (allows overpayment)
	if (hasCashPayment.value && !hasNonCashPayment.value) return true;

	// Non-cash or mixed: only the transfer part may go over the total
	return roundCurrency(totalPaid.value - props.grandTotal - routedPaid.value) <= 0;
});

// nextend Pengiriman: the sale is taken to the customer by our own vehicle.
// Bayar di Tempat (COD) lets it leave unpaid or with a down payment - the
// driver collects the rest at the door (nextend.pengiriman).
const dikirim = ref(false);
const jalurKirim = ref("Pusat");
const bayarDiTempat = ref(false);
const alamatKirim = ref("");
const catatanKirim = ref("");
const isDelivery = computed(() => dikirim.value && props.allowDelivery && !isSalesOrder.value);
const isDeliveryValid = computed(() => !isDelivery.value || alamatKirim.value.trim() !== "");
const isCodUnpaid = computed(
	() =>
		((isDelivery.value && bayarDiTempat.value) || props.codOrder) && remainingAmount.value > 0
);
const isCodFullyPaid = computed(
	() => isDelivery.value && bayarDiTempat.value && remainingAmount.value <= 0
);
// COD tanpa DP: tidak ada uang muka SO maupun pembayaran kasir yang dicatat.
const codNoDp = computed(
	() =>
		Boolean(props.codOrder) &&
		remainingAmount.value > 0 &&
		Number(props.prepaidAmount || 0) <= 0 &&
		totalPaid.value <= 0
);
const codNoDpNotice = computed(() =>
	codNoDp.value
		? __(
				"Pesanan COD tanpa DP: tidak perlu menambahkan pembayaran di kasir. Sopir menagih {0} saat barang sampai.",
				[formatCurrency(remainingAmount.value)]
			)
		: ""
);
const codNoDpBoldNotice = computed(() =>
	__("Tidak perlu menambahkan pembayaran jika tidak ada pembayaran muka dari pelanggan.")
);
const codPaymentNotice = computed(() => {
	if (!isCodUnpaid.value) return "";
	if (codNoDp.value) return codNoDpNotice.value;
	return __("Sisa {0} dibayar di tempat (COD).", [formatCurrency(remainingAmount.value)]);
});

/** Sales Invoice fields of the delivery, null when the customer takes the goods along. */
function deliveryPayload() {
	if (!isDelivery.value) return null;
	return {
		nextend_dikirim: 1,
		nextend_jalur_kirim: jalurKirim.value,
		nextend_bayar_di_tempat: bayarDiTempat.value ? 1 : 0,
		nextend_alamat_kirim: alamatKirim.value.trim(),
		nextend_catatan_kirim: catatanKirim.value.trim(),
	};
}

// -- nextend Treasury: data transfer -----------------------------------------
// Payments by a Mode of Payment of jenis Transfer are checked by treasury in
// the bank app the same day (nextend.treasury). Everything starts filled in;
// the cashier only changes the sender when the account is someone else's.
const TRANSFER_SETUP_KEY = "nextend_transfer_setup";
const transferSetup = ref(readTransferSetup());
// Modes tied to a company's account: transfers plus every other non-cash mode that has one
// (QRIS, debit...). They share the split of paid amount and change; only flagged ones wait for treasury.
const routedModeList = computed(() => [
	...new Set([...(transferSetup.value?.modes || []), ...(transferSetup.value?.rute_modes || [])]),
]);
// A Sales Order must be paid in full: what is still owed, with a reason to read to the customer.
const lunas = computed(() =>
	isSalesOrder.value
		? bayarLunas(props.grandTotal, dpTotal.value, formatCurrency)
		: { minimal: 0, kurang: 0, reason: null }
);
const customerLabel = computed(
	() => props.customer?.customer_name || props.customer?.name || props.customer || ""
);

const transferAllocation = computed(() => {
	const modes = new Set(routedModeList.value);
	const entries = paymentEntries.value.filter((entry) => Number(entry.amount) > 0);
	if (!entries.some((entry) => modes.has(entry.mode_of_payment))) return { destinations: [], cashFirst: false };
	const amounts = Object.create(null);
	for (const { mode_of_payment, amount } of entries) {
		amounts[mode_of_payment] = (amounts[mode_of_payment] || 0) + Number(amount);
	}

	let rows;
	let cashPriority;
	if (props.orderedTransferBills) {
		// Delivery: each non-cash payment goes to one company account; the excess becomes change.
		const routed = Object.fromEntries(Object.entries(amounts).filter(([mode]) => modes.has(mode)));
		rows = deliveryTransferRows(props.orderedTransferBills, routed, transferSetup.value);
	} else {
		const { groups, company } = basketSplit.value;
		const groupTotals = groups.length ? groups : [{ company: props.company || company, amount: 0 }];
		cashPriority = mixedTransferCashPriority(groupTotals, amounts, transferSetup.value?.cash_priority);
		rows = transferByCompany(groupTotals, amounts, props.grandTotal, { cashPriority, change: changeAmount.value });
		// A company without an account for the method: the other company of this sale takes it
		rows = rows.map((row) => {
			if (hasAccount(row.mode, row.company)) return row;
			const other = groupTotals.find((g) => hasAccount(row.mode, g.company));
			return other ? { ...row, company: other.company } : row;
		});
	}
	return {
		destinations: transferDestinations(rows.filter((row) => modes.has(row.mode)), transferSetup.value?.rekening_mode),
		cashFirst: Boolean(cashPriority),
	};
});
const transferRekening = computed(() => transferAllocation.value.destinations);

// -- Transfer rows: one per physical transfer ----------------------------------
const transferRows = ref([]);
// The cashier added, deleted or edited a row: stop proposing rows from the allocation.
const transferManual = ref(false);

function rowDefaults() {
	return { pengirim: "", tanggal: transferSetup.value?.today || today.value };
}

watch(transferRekening, (destinations) => {
	if (transferManual.value) return;
	transferRows.value = seedRows(destinations, transferRows.value, rowDefaults());
}, { flush: "sync" });

// Payment amounts typed on the keypad win over rows the cashier edited by hand.
watch(
	() => paymentEntries.value.map((entry) => [entry.mode_of_payment, entry.amount]),
	() => {
		if (!transferManual.value) return;
		const totals = totalsByMode(transferRows.value);
		const modes = new Set(routedModeList.value);
		const paid = Object.create(null);
		for (const entry of paymentEntries.value) {
			if (modes.has(entry.mode_of_payment) && !entry.is_customer_credit) {
				paid[entry.mode_of_payment] = roundCurrency((paid[entry.mode_of_payment] || 0) + (entry.amount || 0));
			}
		}
		const same = [...new Set([...Object.keys(totals), ...Object.keys(paid)])].every(
			(mode) => Math.abs((totals[mode] || 0) - (paid[mode] || 0)) < 0.01
		);
		if (!same) {
			transferManual.value = false;
			transferRows.value = seedRows(transferRekening.value, transferRows.value, rowDefaults());
		}
	},
	{ deep: true }
);

const transferExcessAmount = computed(() =>
	transferExcess(transferRows.value, totalPaid.value, roundCurrency(props.grandTotal))
);
const transferAddable = computed(() => {
	const companies = new Set(transferRows.value.map((row) => row.company));
	return [...companies];
});
const uploadingBukti = computed(() => transferRows.value.some((row) => row.uploading));

// -- Destination: only the accounts of the companies in this sale ----------------
function hasAccount(mode, company) {
	return modeCompanies(transferSetup.value, mode).includes(company);
}
const saleCompanies = () => payRows.notas.value.map((nota) => nota.id);
function noAccountText(mode, companies) {
	return __(
		"{0} belum punya rekening {1}. Pilih cara bayar lain, atau minta admin melengkapi rekeningnya.",
		[mode, companies.join(__(" dan "))]
	);
}
const destinationReason = computed(() => {
	if (!transferSetup.value) return null;
	const companies = saleCompanies();
	for (const { mode_of_payment: mode, amount } of paymentEntries.value) {
		if (!(amount > 0) || !routedModeList.value.includes(mode)) continue;
		if (!companies.some((company) => hasAccount(mode, company))) return noAccountText(mode, companies);
	}
	const wrong = transferRows.value.find(
		(row) => row.amount > 0 && !(companies.includes(row.company) && hasAccount(row.mode, row.company))
	);
	return wrong ? noAccountText(wrong.mode, [wrong.company]) : null;
});

// Picked a method that has no account: say so at once, before an amount is typed
const pickedNoAccount = computed(() => {
	const picked = lastSelectedMethod.value?.mode_of_payment;
	if (!picked || !transferSetup.value || !routedModeList.value.includes(picked)) return "";
	const companies = saleCompanies();
	return companies.some((company) => hasAccount(picked, company))
		? ""
		: noAccountText(picked, companies);
});

// -- Exact amount (POS Settings): a transfer to a company account may still be higher,
// the excess is cash change.
const isExactMethod = (method) =>
	isExactAmountModeActive.value &&
	!isCashPaymentMethod(method) &&
	!routedModeList.value.includes(method?.mode_of_payment);

function cashMethod() {
	return oneModeOnly.value ? null : paymentMethods.value.find((method) => isCashPaymentMethod(method)) || null;
}

/** Write the rows' totals back to the payment entries (one entry per mode). */
function applyRowsToPayments() {
	const totals = totalsByMode(transferRows.value);
	for (const mode of routedModeList.value) {
		const target = totals[mode] || 0;
		const index = paymentEntries.value.findIndex((e) => e.mode_of_payment === mode && !e.is_customer_credit);
		if (index >= 0) {
			if (target > 0) paymentEntries.value[index].amount = roundCurrency(target);
			else paymentEntries.value.splice(index, 1);
		} else if (target > 0) {
			const method = paymentMethods.value.find((m) => m.mode_of_payment === mode);
			if (method) _upsertPaymentEntry(method, target);
		}
	}
}

function onRowAmount(id, amount) {
	transferManual.value = true;
	transferRows.value = setRowAmount(transferRows.value, id, amount);
	applyRowsToPayments();
}

function onRowField(id, field, value) {
	const row = transferRows.value.find((r) => r.id === id);
	if (row) row[field] = value;
}

function onRowAdd(company) {
	const mode = transferRows.value.find((row) => row.company === company)?.mode || payRows.modeFor(company);
	if (!mode) return;
	transferManual.value = true;
	// Next to the other transfers of the same account.
	const rows = [...transferRows.value];
	const last = rows.map((row) => row.company).lastIndexOf(company);
	rows.splice(last + 1, 0, newRow(company, mode, 0, rowDefaults()));
	transferRows.value = rows;
}

function onRowRemove(id) {
	const cash = cashMethod();
	const { rows, moved } = removeRow(transferRows.value, id, { hasCash: Boolean(cash) });
	transferManual.value = rows.length > 0;
	transferRows.value = rows;
	applyRowsToPayments();
	if (moved.to === "cash" && cash) _upsertPaymentEntry(cash, moved.amount);
}

function readTransferSetup() {
	try {
		return JSON.parse(localStorage.getItem(TRANSFER_SETUP_KEY) || "null");
	} catch {
		return null;
	}
}

// Kept for offline use: the panel still shows with the last known setup.
async function loadTransferSetup() {
	if (props.isOffline) return;
	try {
		const setup = await call("nextend.treasury.transfer.get_kasir_setup", {
			pos_profile: props.posProfile,
		});
		transferSetup.value = setup;
		try {
			localStorage.setItem(TRANSFER_SETUP_KEY, JSON.stringify(setup));
		} catch {
			// storage full or blocked: the setup is simply fetched again next time
		}
	} catch (error) {
		log.warn("[PaymentDialog] Transfer setup unavailable:", error);
	}
}

function resetTransfer() {
	transferRows.value = [];
	transferManual.value = false;
}

async function uploadBukti(id, file) {
	const row = transferRows.value.find((r) => r.id === id);
	if (!row || props.isOffline || row.uploading) return;
	row.uploading = true;
	try {
		row.bukti = await uploadTransferProof(file);
	} catch (error) {
		showWarning(__("Bukti transfer gagal diunggah. Coba unggah lagi."));
		log.error("[PaymentDialog] Upload bukti failed:", error);
	} finally {
		row.uploading = false;
	}
}

// What the invoice carries besides the payment rows: the transfers (one entry per
// physical transfer) and the customer's PO number. Both ride the same document fields.
function transferPayload() {
	const out = {};
	if (transferRows.value.some((row) => row.amount > 0)) {
		out.nextend_transfer_per_tujuan = JSON.stringify(
			entriesPayload(transferRows.value, {
				fallbackSender: customerLabel.value,
				today: transferSetup.value?.today || today.value,
			})
		);
	}
	if (poNo.value.trim()) out.po_no = poNo.value.trim();
	return Object.keys(out).length ? out : null;
}

// -- nextend Faktur Pajak ------------------------------------------------------
// Only a sale with goods of a PKP company (PT) can carry a tax invoice. The consultant
// issues it later from the portal (nextend.tax_portal); here the cashier only ticks the
// box and completes the customer's identity when it is missing. Needs the server, so it
// is not offered offline (the invoice history can ask for it afterwards).
const mintaFaktur = ref(false);
const fakturInfo = ref(null);
const fakturForm = ref({ npwp: "", nama: "", alamat: "", email: "" });
const fakturSaving = ref(false);
const customerName = computed(() => props.customer?.name || props.customer || "");
const fakturDariSpg = computed(() => props.orderFaktur?.customer === customerName.value);

const fakturTersedia = computed(
	() => !props.isOffline && (fakturDariSpg.value || (!isSalesOrder.value && Boolean(fakturInfo.value?.pkp)))
);
const fakturCustomerUmum = computed(
	() => !customerName.value || Boolean(fakturInfo.value?.customer?.umum)
);
const fakturKurang = computed(() =>
	fakturInfo.value?.customer?.kurang || (fakturDariSpg.value && props.orderFaktur?.kurang) || []
);
const fakturEmail = computed(() => fakturInfo.value?.customer?.email || "");
const isFakturValid = computed(
	() =>
		fakturDariSpg.value || !(fakturTersedia.value && mintaFaktur.value) ||
		(!fakturCustomerUmum.value && !fakturKurang.value.length)
);

let fakturRequest = 0;
async function loadFakturInfo() {
	const request = ++fakturRequest;
	fakturInfo.value = null;
	mintaFaktur.value = false;
	if (props.isOffline || (isSalesOrder.value && !fakturDariSpg.value) || !props.items.length) return;
	const { groups, company } = basketSplit.value;
	const companies = groups.length ? groups.map((g) => g.company) : [company || props.company];
	try {
		const info = await call("nextend.tax_portal.info_faktur", {
			companies: JSON.stringify(companies.filter(Boolean)),
			customer: customerName.value || null,
			pos_profile: props.posProfile,
		});
		if (request !== fakturRequest) return;
		fakturInfo.value = info;
	} catch (error) {
		// Not a cashier/staff role or server unreachable: no checkbox, the sale goes on.
		log.warn("[PaymentDialog] Faktur info unavailable:", error);
		return;
	}
	const known = fakturInfo.value?.customer;
	mintaFaktur.value = Boolean(known?.selalu_minta && !known.umum);
	fakturForm.value = {
		npwp: known?.npwp || "",
		nama: known?.nama || "",
		alamat: known?.alamat || "",
		email: known?.email || "",
	};
}

async function saveFakturData() {
	fakturSaving.value = true;
	try {
		await call("nextend.tax_portal.lengkapi_data_faktur", {
			customer: customerName.value,
			npwp: fakturForm.value.npwp,
			nama: fakturForm.value.nama,
			alamat: fakturForm.value.alamat,
			email: fakturForm.value.email,
		});
		await loadFakturInfo();
		mintaFaktur.value = true;
	} catch (error) {
		showWarning(error.message || __("Data faktur gagal disimpan."));
	} finally {
		fakturSaving.value = false;
	}
}

/** Sales Invoice field of the request, null when no tax invoice is asked. */
function fakturPayload() {
	if (fakturDariSpg.value || !(fakturTersedia.value && mintaFaktur.value && isFakturValid.value)) return null;
	return { nextend_minta_faktur: 1 };
}

watch(
	() => [customerName.value, show.value, isSalesOrder.value, fakturDariSpg.value],
	([, open]) => {
		if (open) loadFakturInfo();
		else {
			fakturRequest++;
			mintaFaktur.value = false;
		}
	}
);

// The choice belongs to one sale and one customer: it survives reopening the
// dialog, and goes once the sale is done or somebody else is buying. It
// starts from what the SPG of a loaded order chose; Bayar di Tempat is always
// the cashier's own decision.
function resetDelivery() {
	const order = props.orderDelivery;
	dikirim.value = Boolean(order);
	jalurKirim.value = order?.jalur || "Pusat";
	bayarDiTempat.value = false;
	alamatKirim.value = order?.alamat || "";
	catatanKirim.value = order?.catatan || "";
}
watch(
	() => props.items.length,
	(count) => {
		if (!count) resetDelivery();
	}
);
watch(() => props.customer?.name || props.customer, resetDelivery);
watch(() => props.orderDelivery, resetDelivery, { immediate: true });

function canCompletePayment(onAccount = false) {
	if (uploadingBukti.value) return false;
	if (isCodFullyPaid.value) return false;
	// Transfer beyond the total for a walk-in customer needs the cash-change tick
	// A walk-in customer gets no discount, coupon or promotion (the server refuses it too)
	if (walkInDiscountProblem.value) return false;
	// Delivery date, PO number: the server refuses them (ValidationError)
	if (transaksiProblem.value) return false;
	// Check sales person validation first (mandatory when enabled)
	if (!isSalesPersonValid.value) {
		return false;
	}

	// A delivery needs somewhere to go
	if (!isDeliveryValid.value) {
		return false;
	}

	// A requested tax invoice needs a real customer with complete data
	if (!isFakturValid.value) {
		return false;
	}

	// Receivable payment modes require a customer on the invoice
	if (requiresCustomerForPayment.value && !hasCustomerForPayment.value) {
		return false;
	}

	// Check exact amount validation
	if (!isExactAmountValid.value) {
		return false;
	}

	// One mode of payment, or a down payment split that does not add up
	if (orderBlockReason.value) {
		return false;
	}

	// Bayar di Tempat: nothing or a down payment now, the rest at the door
	if (isCodUnpaid.value) {
		return true;
	}

	// Sales Order already paid in full by its down payment: nothing left to take
	if (props.prepaidAmount > 0 && roundCurrency(props.grandTotal) <= 0) {
		return totalPaid.value === 0;
	}

	// A Sales Order must be paid in full (plan 2026-12-16): orderBlockReason already
	// refused anything short. This does not depend on the POS Settings "Allow
	// Partial Payment", which is about leaving invoices unpaid.
	if (isSalesOrder.value) {
		return !orderBlockReason.value && paymentEntries.value.length > 0;
	}

	// "Pay on Receivable Account": the chosen account holds the unpaid balance
	if ((onAccount || selectedReceivableAccount.value) && props.allowCreditSale) {
		return totalPaid.value <= roundCurrency(props.grandTotal) + 0.01;
	}

	// If partial payment is allowed, can complete with any amount > 0
	if (props.allowPartialPayment) {
		return totalPaid.value > 0 && paymentEntries.value.length > 0;
	}

	// If write-off is applied and covers the remaining amount, can complete
	if (applyWriteOff.value && canWriteOff.value) {
		return paymentEntries.value.length > 0;
	}

	// Otherwise require full payment
	return remainingAmount.value === 0 && paymentEntries.value.length > 0;
}
const canComplete = computed(() => canCompletePayment());

const paymentButtonText = computed(() => {
	if (isCodUnpaid.value) {
		return __("Selesai, bayar di tempat");
	}
	if (props.prepaidAmount > 0 && roundCurrency(props.grandTotal) <= 0) {
		return __("Buat Invoice");
	}
	if (isSalesOrder.value && remainingAmount.value > 0) {
		return __("Sales Order harus lunas");
	}
	// Show "Complete Payment" if fully paid or write-off covers remaining
	if (remainingAmount.value === 0 || (applyWriteOff.value && canWriteOff.value)) {
		return __("Complete Payment");
	}
	if (props.allowPartialPayment && totalPaid.value > 0) {
		return __("Partial Payment");
	}
	return __("Complete Payment");
});

// Use quick amounts composable for smart amount suggestions
// Cash methods show rounded/ceil amounts (physical denominations),
// non-cash methods show the exact fractional amount
const isLastMethodCash = computed(() => {
	return !lastSelectedMethod.value || isCashPaymentMethod(lastSelectedMethod.value);
});
const { quickAmounts } = useQuickAmounts(remainingAmount, isLastMethodCash);

// Whether a quick amount button should be disabled in exact-amount mode
// Non-cash methods can only pay the exact remaining — no rounding allowed
const noMoreText = (method) =>
	__(
		"Tagihan sudah tertutup, jadi {0} tidak bisa ditambah. Untuk uang lebih, terima tunai atau transfer ke rekening perusahaan.",
		[method.mode_of_payment]
	);

function isQuickAmountDisabled(amount) {
	return isExactMethod(lastSelectedMethod.value) && amount !== roundCurrency(remainingAmount.value);
}

// Preload payment methods and sales persons when posProfile is set.
// Watches both posProfile AND enableSalesPersons to fix a race condition:
// posProfile is available immediately (from shiftStore), but POS settings
// load asynchronously (from bootstrap/API). When settings load after the
// posProfile watcher fires, enableSalesPersons is still "Disabled" (default)
// and the sales persons fetch gets skipped entirely. By watching both
// dependencies, the fetch triggers as soon as both conditions are met,
// regardless of which resolves first.
watch(
	() => [props.posProfile, settingsStore.enableSalesPersons],
	([newProfile, salesPersonsEnabled]) => {
		if (!newProfile) return;

		// Payment methods have their own internal loading guard
		loadPaymentMethods();

		// Fetch sales persons only when: feature is enabled, not already loaded, and not in-flight
		if (salesPersonsEnabled && salesPersons.value.length === 0 && !loadingSalesPersons.value) {
			refreshSalesPersons();
		}
	},
	{ immediate: true }
);

// Pre-fetch customer balance when customer changes (before dialog opens)
// This ensures data is available immediately when dialog opens
watch(
	() => [props.customer?.name || props.customer, props.company, customerCreditEnabled.value],
	([customer, company, creditEnabled]) => {
		paymentEntries.value = paymentEntries.value.filter((entry) => !entry.is_customer_credit);
		customerCredit.value = [];
		if (creditEnabled && customer && company) {
			log.debug("[PaymentDialog] Pre-fetching customer balance for:", customer);
			customerBalanceResource.fetch();
			customerCreditResource.fetch();
		}
	},
	{ immediate: true }
);

watch(show, (newVal) => {
	if (newVal) {
		// Reset state when dialog opens (but NOT customerBalance - it's pre-fetched)
		paymentEntries.value = [];
		customAmount.value = "";
		numpadClear();
		mobileCustomAmount.value = "";
		lastSelectedMethod.value = null;
		selectedReceivableAccount.value = "";
		customerCredit.value = [];
		// Refetch credit sources every time the dialog opens. The pre-fetch
		// watcher only fires when customer/company changes, so reopening the
		// dialog for the same customer would otherwise leave credit_details
		// empty and break "Apply Customer Credit" with an allocation error.
		// customerBalance is also refetched so the displayed balance reflects
		// any redemptions made by other cashiers since the last open.
		const creditEnabled = customerCreditEnabled.value;
		if (creditEnabled && props.customer && props.company) {
			customerBalanceResource.fetch();
			customerCreditResource.fetch();
		}
		selectedSalesPersons.value = [];
		if (props.lockedSalesPerson) {
			const locked = salesPersons.value.find((p) => p.name === props.lockedSalesPerson);
			selectedSalesPersons.value.push({
				sales_person: props.lockedSalesPerson,
				sales_person_name: locked?.sales_person_name || props.lockedSalesPerson,
				allocated_percentage: 100,
			});
		} else if (props.directSalesPerson && settingsStore.isSingleSalesPerson) {
			selectedSalesPersons.value.push({
				sales_person: props.directSalesPerson.sales_person,
				sales_person_name: props.directSalesPerson.sales_person_name,
				allocated_percentage: 100,
			});
		}
		salesPersonSearch.value = "";
		applyWriteOff.value = false; // Reset write-off state
		// Set default delivery date to today for Sales Orders
		refreshToday();
		deliveryDate.value = isSalesOrder.value ? today.value : "";
		if (props.fixedOrder) deliveryDate.value = props.fixedOrder.deliveryDate || "";
		loadTransferSetup();
		resetTransfer();
		poNo.value = props.fixedOrder?.poNo || "";
		paymentSent = false;
		restoreEntries();

		// Debug logging
		log.debug("[PaymentDialog] Dialog opened with props:", {
			allowCreditSale: props.allowCreditSale,
			allowCustomerCreditPayment: props.allowCustomerCreditPayment,
			allowWriteOff: props.allowWriteOff,
			writeOffLimit: props.writeOffLimit,
			customer: props.customer,
			company: props.company,
			posProfile: props.posProfile,
		});

		// Set default payment method if already loaded
		if (paymentMethods.value.length > 0 && !lastSelectedMethod.value) {
			const defaultMethod = paymentMethods.value.find((m) => m.default);
			lastSelectedMethod.value = defaultMethod || paymentMethods.value[0];
		}

		if (creditEnabled) {
			log.debug(
				"[PaymentDialog] Customer credit/balance refetch triggered, current balance:",
				customerBalance.value
			);
		}

		// Load wallet info if customer is selected
		if (props.customer && props.company) {
			log.debug("[PaymentDialog] Loading wallet info...");
			loadingWallet.value = true;
			walletInfoResource.fetch();
		} else {
			// Reset wallet info only if no customer
			walletInfo.value = {
				wallet_enabled: false,
				wallet_exists: false,
				wallet_balance: 0,
				wallet_name: null,
			};
		}
	}
});

// ===========================================
// Payment Method Press Handler (Long Press Support)
// Uses composable for clean, reusable press handling
// ===========================================

// Select payment method (tap action)
function selectPaymentMethod(method) {
	lastSelectedMethod.value = method;
	log.debug("[PaymentDialog] Selected payment method:", method.mode_of_payment);
}

// "Pay on Receivable Account": choose the account that holds the unpaid balance (the
// invoice's debit_to). It's a destination, not a tendered amount — the outstanding is
// grand_total minus the cash tendered. Tapping again clears it (back to default Debtors).
function toggleReceivableAccount(acc) {
	if (!hasCustomerForPayment.value) {
		showWarning(__("Please select a customer before paying on account"));
		return;
	}
	selectedReceivableAccount.value = selectedReceivableAccount.value === acc.name ? "" : acc.name;
	// Drop the active payment-method highlight so only one option looks active at a time.
	if (selectedReceivableAccount.value) {
		lastSelectedMethod.value = null;
	}
}

// Helper to get default non-wallet payment method
function getDefaultNonWalletMethod() {
	// First try to find the default method that's not a wallet payment
	const defaultMethod = paymentMethods.value.find(
		(m) => m.default && !isWalletPaymentMethod(m.mode_of_payment)
	);
	if (defaultMethod) return defaultMethod;

	// Otherwise, find any non-wallet method (preferably Cash)
	const cashMethod = paymentMethods.value.find(
		(m) =>
			!isWalletPaymentMethod(m.mode_of_payment) &&
			(m.mode_of_payment.toLowerCase().includes("cash") || m.type?.toLowerCase() === "cash")
	);
	if (cashMethod) return cashMethod;

	// Fall back to first non-wallet method
	return paymentMethods.value.find((m) => !isWalletPaymentMethod(m.mode_of_payment));
}

// Helper to switch to next payment method after partial wallet payment
function switchToNextPaymentMethod(partialAmount) {
	const nextMethod = getDefaultNonWalletMethod();
	if (nextMethod) {
		lastSelectedMethod.value = nextMethod;
		// Pre-fill numpad with remaining amount for convenience
		const newRemaining = roundCurrency(remainingAmount.value);
		if (newRemaining > 0) {
			setNumpadValue(newRemaining);
			// Also set mobile custom amount
			mobileCustomAmount.value = newRemaining.toFixed(2);
		}
		showInfo(
			__("Points applied: {0}. Please pay remaining {1} with {2}", [
				formatCurrency(partialAmount),
				formatCurrency(newRemaining),
				__(nextMethod.mode_of_payment),
			])
		);
	}
}

// Consolidate payment entries: if a row with the same mode already exists,
// add to it instead of creating a duplicate row.
function _upsertPaymentEntry(method, amt) {
	// One Sales Order payment, one mode of payment (plan 2026-11-29 D6)
	const other = oneModeOnly.value
		? paymentEntries.value.find(
				(e) => e.mode_of_payment !== method.mode_of_payment && (e.amount || 0) > 0
			)
		: null;
	if (other) {
		paymentRefusal.value = __(
			"Satu pembayaran Sales Order hanya satu metode bayar. Hapus pembayaran {0} dulu.",
			[other.mode_of_payment]
		);
		showWarning(paymentRefusal.value);
		return;
	}
	const mode = method.mode_of_payment;
	if (
		transferSetup.value &&
		routedModeList.value.includes(mode) &&
		!saleCompanies().some((company) => hasAccount(mode, company))
	) {
		showWarning(noAccountText(mode, saleCompanies()));
		return;
	}
	if (isReceivablePaymentMethod(method) && !hasCustomerForPayment.value) {
		showWarning(
			__("Please select a customer before paying with {0}", [method.mode_of_payment]),
		);
		return;
	}

	const existing = paymentEntries.value.find(
		(e) => e.mode_of_payment === method.mode_of_payment && !e.is_customer_credit
	);
	if (existing) {
		existing.amount = roundCurrency((existing.amount || 0) + amt);
	} else {
		paymentEntries.value.push({
			mode_of_payment: method.mode_of_payment,
			amount: roundCurrency(amt),
			type: method.type || __("Cash"),
			is_wallet_payment: isWalletPaymentMethod(method.mode_of_payment),
		});
	}
}

// Quick add payment (long press action)
function quickAddPayment(method) {
	if (remainingAmount.value <= 0) return;

	lastSelectedMethod.value = method;

	let amt = remainingAmount.value;
	let isPartialWalletPayment = false;

	// Wallet payment validation: limit to available balance
	if (isWalletPaymentMethod(method.mode_of_payment)) {
		const walletAvailable = availableWalletBalance.value;
		if (walletAvailable <= 0) {
			showWarning(__("No redeemable points available"));
			return;
		}
		if (amt > walletAvailable) {
			// Limit payment to available redeemable points
			amt = walletAvailable;
			isPartialWalletPayment = true;
		}
	}

	// Exact amount validation for non-cash payments
	if (isExactMethod(method)) {
		const currentNonCashTotal = paymentEntries.value
			.filter((entry) => {
				const m = paymentMethods.value.find(
					(pm) => pm.mode_of_payment === entry.mode_of_payment
				);
				return m && !isCashPaymentMethod(m) && !entry.is_customer_credit;
			})
			.reduce((sum, entry) => sum + (entry.amount || 0), 0);

		const maxAllowed = roundCurrency(props.grandTotal) - currentNonCashTotal;

		if (maxAllowed <= 0) {
			showWarning(noMoreText(method));
			return;
		}

		// For quick add (long press), always use exact remaining amount
		amt = maxAllowed;
	}

	// For mixed payments in exact amount mode, validate total doesn't exceed grand total
	if (isExactAmountModeActive.value && hasNonCashPayment.value && isCashPaymentMethod(method)) {
		const maxAllowed = roundCurrency(props.grandTotal) - totalPaid.value;
		if (maxAllowed <= 0) {
			showInfo(__("Tagihan sudah lunas. Tidak perlu tambah pembayaran."));
			return;
		}
		// For quick add (long press), use exact remaining to complete payment
		amt = maxAllowed;
	}

	_upsertPaymentEntry(method, roundCurrency(amt));
	log.debug("[PaymentDialog] Long press payment added:", method.mode_of_payment);

	// If this was a partial wallet payment, switch to another payment method
	if (isPartialWalletPayment) {
		nextTick(() => {
			switchToNextPaymentMethod(amt);
		});
	}
}

// Initialize long press composable with callbacks
const {
	onPointerDown: handlePointerDown,
	onPointerUp: handlePointerUp,
	onPointerCancel: handlePointerCancel,
} = useLongPress({
	duration: 500,
	onTap: selectPaymentMethod,
	onLongPress: quickAddPayment,
});

// Wrapper handlers to pass method to composable
function onPaymentMethodDown(method, event) {
	handlePointerDown(event, method);
}

function onPaymentMethodUp(method) {
	handlePointerUp(method);
}

function onPaymentMethodCancel() {
	handlePointerCancel();
}

// Overpayment confirmation via nested Radix Dialog (no Teleport / pointer-events hacks)
const overpayConfirmVisible = ref(false);
const overpayConfirmTitle = ref("");
const overpayConfirmMessage = ref("");
let overpayConfirmResolve = null;

function showOverpayConfirm({ title, message }) {
	return new Promise((resolve) => {
		overpayConfirmTitle.value = title;
		overpayConfirmMessage.value = message;
		overpayConfirmResolve = resolve;
		overpayConfirmVisible.value = true;
	});
}

function resolveOverpayConfirm(result) {
	const resolve = overpayConfirmResolve;
	overpayConfirmResolve = null;
	overpayConfirmVisible.value = false;
	resolve?.(result);
}

// Handle Radix closing the confirm dialog (escape key / outside click)
watch(overpayConfirmVisible, (visible) => {
	if (!visible && overpayConfirmResolve) {
		const resolve = overpayConfirmResolve;
		overpayConfirmResolve = null;
		resolve(false);
	}
});

// Add custom amount for a method
async function addCustomPayment(method, amount, opts = {}) {
	log.debug("[PaymentDialog] Add custom payment:", {
		method: method.mode_of_payment,
		amount: amount,
		currentEntries: paymentEntries.value.length,
	});

	let amt = Number.parseFloat(amount);
	if (!amt || amt <= 0) return;

	let isPartialWalletPayment = false;

	// Wallet payment validation: limit to available balance
	if (isWalletPaymentMethod(method.mode_of_payment)) {
		const walletAvailable = availableWalletBalance.value;
		if (walletAvailable <= 0) {
			showWarning(__("No redeemable points available"));
			return;
		}
		if (amt > walletAvailable) {
			// Limit payment to available redeemable points
			amt = walletAvailable;
			isPartialWalletPayment = true;
		}
	}

	// Exact amount validation for non-cash payments
	if (isExactMethod(method)) {
		// Calculate the remaining amount after ALL existing payments (cash + non-cash)
		// Non-cash payments in exact amount mode must equal the remaining balance exactly
		const maxAllowed = roundCurrency(props.grandTotal - totalPaid.value);

		if (maxAllowed <= 0) {
			showWarning(noMoreText(method));
			return;
		}

		// Warn and reject if amount doesn't match exact remaining (use rounded comparison to avoid floating-point issues)
		if (roundCurrency(amt) !== maxAllowed) {
			showWarning(
				__("{0} harus pas {1}. Ketik nominal itu, atau terima kelebihannya dalam tunai.", [
					method.mode_of_payment,
					formatCurrency(maxAllowed),
				])
			);
			return;
		}

		// Use the maxAllowed value to ensure exact match
		amt = maxAllowed;
	}

	// For mixed payments in exact amount mode, validate total doesn't exceed grand total
	if (isExactAmountModeActive.value && hasNonCashPayment.value && isCashPaymentMethod(method)) {
		const newTotal = totalPaid.value + amt;
		if (newTotal > roundCurrency(props.grandTotal)) {
			showWarning(
				__("Tunai paling banyak {0} karena pembayaran non-tunainya harus pas. Kurangi nominal tunai.", [
					formatCurrency(roundCurrency(props.grandTotal) - totalPaid.value),
				])
			);
			return;
		}
	}

	// Block the action when adding this payment would cause a large overpayment.
	// This catches accidental double-adds (e.g., quick amount tap then numpad add)
	// that would result in giving back excessive change.
	if (!opts.skipOverpayConfirm && allowsOverpayment.value && isCashPaymentMethod(method)) {
		const grandTotal = roundCurrency(props.grandTotal);
		const newTotal = roundCurrency(totalPaid.value + amt);
		const overpay = newTotal - grandTotal;
		if (grandTotal > 0 && overpay > 0 && overpay > grandTotal) {
			const confirmed = await showOverpayConfirm({
				title: __("Large Overpayment"),
				message: __("Change due would be {0}. Continue?", [formatCurrency(overpay)]),
			});
			if (!confirmed) return;
		}
	}

	_upsertPaymentEntry(method, amt);

	log.debug("[PaymentDialog] Payment added, new entries:", paymentEntries.value);
	customAmount.value = "";

	// If this was a partial wallet payment, switch to another payment method
	if (isPartialWalletPayment) {
		nextTick(() => {
			switchToNextPaymentMethod(amt);
		});
	}
}

// Apply existing customer credit to payment
function applyCustomerCredit() {
	log.debug("[PaymentDialog] Apply customer credit:", {
		totalCredit: totalAvailableCredit.value,
		remainingAmount: remainingAmount.value,
		currentEntries: paymentEntries.value.length,
	});

	if (!customerCreditEnabled.value || remainingAmount.value <= 0 || remainingAvailableCredit.value <= 0) return;

	// Calculate how much credit to apply (min of remaining amount and available credit)
	const creditToApply = Math.min(remainingAmount.value, remainingAvailableCredit.value);

	// Add credit as a payment entry
	paymentEntries.value.push({
		mode_of_payment: "Customer Credit",
		amount: roundCurrency(creditToApply),
		type: "Credit",
		is_customer_credit: true,
		credit_details: customerCredit.value.map((credit) => ({
			...credit,
			credit_to_redeem: 0, // Will be calculated on backend
		})),
	});

	log.debug("[PaymentDialog] Existing credit applied, new entries:", paymentEntries.value);
}

// Add "Pay on Account" - Credit Sale (invoice with outstanding amount)
function addCreditAccountPayment() {
	if (!canPayOnAccount.value) return;
	if (paymentEntries.value.length) return completePayment(true);
	log.debug("[PaymentDialog] Add credit account payment (Pay Later):", {
		grandTotal: props.grandTotal,
		currentPaid: totalPaid.value,
		remainingAmount: remainingAmount.value,
	});

	if (!isDeliveryValid.value || !isFakturValid.value || transaksiProblem.value) return;

	// Close dialog and complete as credit sale (0 payment)
	// The backend will create an invoice with outstanding amount
	const paymentData = {
		payments: [], // No payments - full amount on credit
		change_amount: 0,
		is_partial_payment: false,
		is_credit_sale: true, // Mark as credit sale
		paid_amount: 0,
		outstanding_amount: props.grandTotal,
		delivery: deliveryPayload(),
		transfer: transferPayload(),
		faktur: fakturPayload(),
	};

	log.debug("[PaymentDialog] Emitting credit sale payment-completed:", paymentData);
	emit("payment-completed", paymentData);
	show.value = false;
}

function clearAll() {
	paymentEntries.value = [];
	customAmount.value = "";
}

// ===========================================
// Phone payment entry (MobilePaymentPanel). The panel only shows state and reports taps;
// every rule is still the one above (addCustomPayment, canComplete, completePayment).
// ===========================================
const uiStore = usePOSUIStore();
const phoneUi = computed(() => {
	void show.value; // decided afresh each time the dialog opens
	return uiStore.isMobileUi && isMobileUiActive();
});
const { busy: phoneBusy, run: phoneRun } = useBusy();
// Pill badges on the phone use the same Rp format as the keypad panel (no decimals)
const rupiahPhone = (n) => rupiah(n, currencySymbol.value);

// What the selected method has been given so far
const phoneMethodAmount = computed(() =>
	lastSelectedMethod.value
		? roundCurrency(getMethodTotal(lastSelectedMethod.value.mode_of_payment))
		: 0
);
// What the selected method has to cover: the bill minus what the other methods already pay
const phoneDue = computed(() => {
	const others = totalPaid.value - phoneMethodAmount.value;
	return Math.max(0, roundCurrency(roundCurrency(props.grandTotal) - others));
});
const phoneExactOnly = computed(
	() => !!lastSelectedMethod.value && isExactMethod(lastSelectedMethod.value)
);
const phoneModeLabels = computed(() =>
	Object.fromEntries(paymentMethods.value.map((m) => [m.mode_of_payment, __(m.mode_of_payment)]))
);
const phoneCanPay = computed(() => canComplete.value && !props.isSubmitting);
const phonePayLabel = computed(() =>
	paymentButtonText.value === __("Complete Payment") ? __("Bayar") : paymentButtonText.value
);
// Why Bayar is off when it is not the amount (the amount shows as Kurang under the display)
const phoneHint = computed(() => {
	if (pickedNoAccount.value) return pickedNoAccount.value;
	if (phoneCanPay.value) return "";
	if (phoneFix.value) return phoneFix.value.text;
	if (transaksiProblem.value) return __(transaksiProblem.value.text);
	if (!isDeliveryValid.value) return __("Isi alamat pengiriman di bagian bawah.");
	if (!isFakturValid.value) return __("Lengkapi data faktur pajak di bagian bawah.");
	if (requiresCustomerForPayment.value && !hasCustomerForPayment.value) {
		return __("Pilih pelanggan dulu untuk metode ini.");
	}
	if (orderBlockReason.value) return orderBlockReason.value;
	if (!isExactAmountValid.value) return __("Total harus sama dengan tagihan.");
	return "";
});

// The hint above Bayar: scroll to the wrong field (the phone has no steps to open)
function phoneGoFix() {
	const id = phoneFix.value?.stepId;
	const target = document.querySelector(
		id === "transaksi" ? "[data-test='transaksi-fields']" : `[data-fix-step='${id}']`
	);
	target?.scrollIntoView({ block: "center", behavior: "smooth" });
	target?.querySelector("input, textarea")?.focus({ preventScroll: true });
}

// "Uang diterima" is set, not added: the keypad edits the amount the method already has.
// A rule that refuses the new amount (addCustomPayment warns) keeps the old one.
async function setMethodAmount(amount) {
	const method = lastSelectedMethod.value;
	if (!method) return;
	const before = paymentEntries.value;
	const sameMethod = (e) => e.mode_of_payment === method.mode_of_payment && !e.is_customer_credit;
	paymentEntries.value = before.filter((e) => !sameMethod(e));
	if (!(amount > 0)) return;
	await addCustomPayment(method, amount, { skipOverpayConfirm: true });
	if (!paymentEntries.value.some(sameMethod)) paymentEntries.value = before;
}

function phoneUsePas() {
	setMethodAmount(phoneDue.value);
}

function phoneSelectEntry(entry) {
	const method = paymentMethods.value.find((m) => m.mode_of_payment === entry.mode_of_payment);
	if (method) selectPaymentMethod(method);
}

function removePaymentEntry(entry) {
	paymentEntries.value = paymentEntries.value.filter((e) => e !== entry);
}

async function phonePay() {
	if (!phoneCanPay.value) return;
	await phoneRun(async () => {
		// The keypad sets amounts without the "Large Overpayment" question; ask once here.
		const grand = roundCurrency(props.grandTotal);
		if (allowsOverpayment.value && grand > 0 && changeAmount.value > grand) {
			const confirmed = await showOverpayConfirm({
				title: __("Large Overpayment"),
				message: __("Change due would be {0}. Continue?", [formatCurrency(changeAmount.value)]),
			});
			if (!confirmed) return;
		}
		await completePayment();
		if (!show.value) haptic(25);
	});
}

// -- A save that failed: the cashier corrects the wrong part instead of typing all again
let lastEntries = null;
let keptEntries = null;
const saleKey = () =>
	JSON.stringify([props.grandTotal, customerName.value, props.company, props.targetDoctype]);
const snapshotEntries = () => ({
	key: saleKey(),
	payments: paymentEntries.value.map((entry) => ({ ...entry })),
	rows: transferRows.value.map((row) => ({ ...row })),
	manual: transferManual.value,
});
function restoreEntries() {
	const kept = keptEntries;
	keptEntries = null;
	if (!kept || kept.key !== saleKey()) return;
	transferManual.value = true;
	transferRows.value = kept.rows;
	paymentEntries.value = kept.payments;
	transferManual.value = kept.manual;
}
/** Called by the page when the server refused the payment: the next opening shows it again. */
function keepEntries() {
	keptEntries = lastEntries;
}
defineExpose({ keepEntries });

let paymentSent = false;
async function completePayment(onAccount = false) {
	log.debug("[PaymentDialog] Complete payment called:", {
		canComplete: canComplete.value,
		totalPaid: totalPaid.value,
		grandTotal: props.grandTotal,
		allowPartialPayment: props.allowPartialPayment,
		paymentEntries: paymentEntries.value,
		salesPersons: selectedSalesPersons.value,
		writeOff: {
			canWriteOff: canWriteOff.value,
			applyWriteOff: applyWriteOff.value,
			writeOffAmount: writeOffAmount.value,
		},
	});

	// A wrong step: say which one and open it, instead of a silent refusal
	const wrong = blockers.value[0];
	if (wrong) {
		if (wizardOn.value) goStep(wrong.id);
		showWarning(
			wrong.id === "transaksi" && transaksiProblem.value
				? __(transaksiProblem.value.text)
				: __("{0} belum lengkap: {1}", [stepName(wrong), __(wrong.problem)])
		);
		return;
	}
	if (!canCompletePayment(onAccount === true)) {
		log.warn("[PaymentDialog] Cannot complete - validation failed");
		return;
	}
	if (uploadingBukti.value || paymentSent) return;
	paymentSent = true; // one tap, one payment: reset when the dialog opens again
	lastEntries = snapshotEntries();

	// "Pay on Receivable Account": the chosen account holds the unpaid balance (the invoice's
	// debit_to). Tendered payments are real money; whatever is left (grand_total − tendered)
	// stays outstanding on that account — it is NOT a payment row.
	const receivableAccount = selectedReceivableAccount.value || null;

	// Partial when the tendered amount (plus write-off) doesn't cover the total.
	const effectivePaid = totalPaid.value + writeOffAmount.value;
	const isPartial = effectivePaid < props.grandTotal;
	const outstanding = isPartial ? roundCurrency(props.grandTotal - effectivePaid) : 0;

	const paymentData = {
		payments: paymentEntries.value.filter((entry) => (entry.amount || 0) > 0),
		change_amount: changeAmount.value,
		is_partial_payment: isPartial,
		paid_amount: totalPaid.value,
		outstanding_amount: outstanding,
		sales_team: selectedSalesPersons.value.length > 0 ? selectedSalesPersons.value : null,
		delivery_date: isSalesOrder.value ? deliveryDate.value : null,
		// Write-off data
		write_off_amount: writeOffAmount.value,
		is_write_off: writeOffAmount.value > 0,
		// Chosen receivable account → invoice debit_to. With no tendered payment it's a
		// full credit sale, so flag it to allow the no-payment submit (backend re-checks
		// the allow_credit_sale gate).
		receivable_account: receivableAccount,
		is_credit_sale: !!receivableAccount && paymentEntries.value.length === 0,
		delivery: deliveryPayload(),
		transfer: transferPayload(),
		faktur: fakturPayload(),
	};

	log.debug("[PaymentDialog] Emitting payment-completed:", paymentData);

	emit("payment-completed", paymentData);

	show.value = false;
}

function formatCurrency(amount) {
	return formatCurrencyId(Number.parseFloat(amount || 0), props.currency);
}

// Get total amount for a specific payment method
function getMethodTotal(methodName) {
	return paymentEntries.value
		.filter((entry) => entry.mode_of_payment === methodName)
		.reduce((sum, entry) => sum + (entry.amount || 0), 0);
}

// Additional discount handlers
function handleAdditionalDiscountChange() {
	let discountValue = localAdditionalDiscount.value;
	let discountAmount = 0;

	// If percentage mode, calculate amount
	if (additionalDiscountType.value === "percentage") {
		// Validate against max_discount_allowed if configured
		if (
			settingsStore.maxDiscountAllowed > 0 &&
			discountValue > settingsStore.maxDiscountAllowed
		) {
			localAdditionalDiscount.value = settingsStore.maxDiscountAllowed;
			discountValue = settingsStore.maxDiscountAllowed;
			// Show warning toast
			showWarning(
				__("Maximum allowed discount is {0}%", [settingsStore.maxDiscountAllowed])
			);
		}

		// Ensure percentage is between 0-100
		if (discountValue > 100) {
			localAdditionalDiscount.value = 100;
			discountValue = 100;
		}

		// Convert percentage to amount
		discountAmount = (props.subtotal * discountValue) / 100;
	} else {
		// Amount mode
		discountAmount = discountValue;

		// For amount mode, check if it exceeds percentage limit when converted
		if (settingsStore.maxDiscountAllowed > 0 && props.subtotal > 0) {
			const percentageEquivalent = (discountAmount / props.subtotal) * 100;
			if (percentageEquivalent > settingsStore.maxDiscountAllowed) {
				const maxAmount = (props.subtotal * settingsStore.maxDiscountAllowed) / 100;
				localAdditionalDiscount.value = maxAmount;
				discountAmount = maxAmount;
				// Show warning toast
				showWarning(
					__("Maximum allowed discount is {0}% ({1} {2})", [
						settingsStore.maxDiscountAllowed,
						props.currency,
						maxAmount.toFixed(2),
					])
				);
			}
		}
	}

	// Ensure discount doesn't exceed subtotal
	if (discountAmount > props.subtotal) {
		if (additionalDiscountType.value === "amount") {
			localAdditionalDiscount.value = props.subtotal;
		}
		discountAmount = props.subtotal;
	}

	// Ensure non-negative
	if (discountAmount < 0) {
		localAdditionalDiscount.value = 0;
		discountAmount = 0;
	}

	emit("update-additional-discount", discountAmount);
}

function handleAdditionalDiscountTypeChange() {
	// Don't reset - preserve last value when toggling type
	// Just recalculate to ensure it's within limits
	handleAdditionalDiscountChange();
}

function incrementDiscount() {
	const step = additionalDiscountType.value === "percentage" ? 1 : 5;
	localAdditionalDiscount.value = (localAdditionalDiscount.value || 0) + step;
	handleAdditionalDiscountChange();
}

function decrementDiscount() {
	const step = additionalDiscountType.value === "percentage" ? 1 : 5;
	const newValue = (localAdditionalDiscount.value || 0) - step;
	localAdditionalDiscount.value = newValue < 0 ? 0 : newValue;
	handleAdditionalDiscountChange();
}

// Watch for dialog open to sync additional discount from parent
watch(
	() => props.modelValue,
	(isOpen) => {
		if (isOpen) {
			// Only sync when dialog opens, not continuously
			localAdditionalDiscount.value = props.additionalDiscount || 0;
		}
	}
);

// ===========================================
// Steps (desktop): the dialog walks the cashier through what applies to this sale
// ===========================================
const poNo = ref("");
// What the server would refuse in the Transaksi step (delivery date, PO number, walk-in
// discount): said under the field and in the step, before the cashier moves on.
const transaksiCheck = computed(() =>
	validateTransaction({
		// A saved order's date was checked when it was made
		isSalesOrder: isSalesOrder.value && !props.fixedOrder,
		deliveryDate: deliveryDate.value,
		today: today.value,
		poNo: poNo.value,
		walkInDiscount: walkInDiscountProblem.value,
	})
);
const transaksiProblem = computed(
	() => Object.values(transaksiCheck.value).find(Boolean) || null
);
// The date rolls over at midnight while the dialog stays open.
watch(show, (open) => {
	clearInterval(todayTimer);
	if (open) todayTimer = setInterval(refreshToday, 30000);
});
onBeforeUnmount(() => clearInterval(todayTimer));
// Walk-in customer: the POS profile's default customer (or none). Offline the faktur
// info is unavailable, so only "no customer" counts; the server enforces the rest.
const walkIn = computed(() => !customerName.value || Boolean(fakturInfo.value?.customer?.umum));
const walkInDiscountProblem = computed(
	() =>
		walkIn.value &&
		(Number(props.discountAmount) > 0 || Number(props.additionalDiscount) > 0 || Number(props.appliedOfferCount) > 0)
);
const wizardOn = computed(() => !phoneUi.value && !isMobileView.value);
const wizardBayar = computed(() => wizardOn.value && activeStep.value === "bayar");
const showSalesStep = computed(
	() =>
		!props.fixedOrder &&
		settingsStore.enableSalesPersons &&
		!(settingsStore.isSingleSalesPerson && !props.lockedSalesPerson)
);
const payRows = usePayRows({
	groups: computed(() => basketSplit.value.groups),
	company: () => props.company || basketSplit.value.company,
	grandTotal: () => props.grandTotal,
	bills: () => props.orderedTransferBills,
	transferSetup,
	transferRows,
	transferManual,
	paymentEntries,
	paymentMethods,
	customerCredit,
	creditEnabled: customerCreditEnabled,
	walkIn,
	oneModeOnly,
	hiddenModes: hiddenPerluCek,
	perluCek: perluCekModes,
	pkpCompanies: computed(() => (fakturInfo.value ? fakturInfo.value.pkp_companies || [] : null)),
	customerLabel,
	isCash: isCashPaymentMethod,
	rowDefaults,
	applyRowsToPayments,
	upsertEntry: _upsertPaymentEntry,
	refuse: (text) => {
		paymentRefusal.value = text;
		showWarning(text);
	},
	money: (n) => formatCurrency(n).replace("Rp ", "Rp"),
});
const money = (n) => formatCurrency(n).replace("Rp ", "Rp");

// Where the payment stands, for the Bayar step of the step bar.
const bayarState = computed(() => {
	const a = payRows.alloc.value;
	if (a.totalKurang > 0) return { ok: false, summary: __("Kurang {0}", [money(a.totalKurang)]) };
	if (walkIn.value && a.saldo > 0) return { ok: false, summary: __("Kelebihan transfer") };
	return { ok: true, summary: payRows.rowsView.value.length ? __("Lunas") : "" };
});
const steps = computed(() =>
	buildSteps({
		bayar: bayarState.value,
		isSalesOrder: isSalesOrder.value,
		poNo: poNo.value.trim(),
		showSales: Boolean(showSalesStep.value),
		salesOk: isSalesPersonValid.value,
		salesCount: selectedSalesPersons.value.length,
		showDelivery: Boolean(props.allowDelivery) && !isSalesOrder.value,
		deliveryOn: isDelivery.value,
		deliveryOk: isDeliveryValid.value,
		showFaktur: Boolean(fakturTersedia.value) && !walkIn.value,
		fakturOn: fakturDariSpg.value || mintaFaktur.value,
		fakturOk: isFakturValid.value,
		walkIn: walkIn.value,
		discount: Number(props.discountAmount) || 0,
		hasCoupon: Number(props.appliedOfferCount) > 0,
		transaksiProblems: Object.values(transaksiCheck.value)
			.filter(Boolean)
			.map((p) => p.short),
	})
);
const activeStep = ref("bayar");
const stepNav = computed(() => neighbours(steps.value, activeStep.value));
const blockers = computed(() => blockingSteps(steps.value));
// "Berikutnya" is off while this step is wrong, and Bayar is not reachable while any is.
const fix = computed(() => fixHint(steps.value));
const phoneFix = computed(() => (phoneUi.value ? fixHint(steps.value, __("di isian di atas")) : null));
const nextBlocked = computed(() => {
	const current = steps.value.find((step) => step.id === activeStep.value);
	if (current && current.id !== "bayar" && !current.ok) return true;
	return stepNav.value.next?.id === "bayar" && blockers.value.length > 0;
});
const stepIs = (id) => !wizardOn.value || activeStep.value === id;
function goStep(id) {
	activeStep.value = id;
}
// Keep the step when the list changes (a step may disappear, e.g. the customer became walk-in).
watch(steps, (list) => {
	activeStep.value = keepActive(list, activeStep.value);
});
// Open at the first step that still needs the cashier.
watch(show, (open) => {
	if (open) activeStep.value = firstOpenStep(steps.value);
});

// -- Bayar step: right-hand panel and the buttons ----------------------------------------
const stepName = (step) => (step.raw ? step.label : __(step.label));

function onPayAdd(key, method) {
	payRows.add(key, method);
}

async function uploadPayProof(rowId, file) {
	const row = payRows.rowsView.value.find((r) => r.id === rowId);
	const id = Number(String(rowId).replace("t:", ""));
	if (row?.kind === "transfer") await uploadBukti(id, file);
}

const payPanel = computed(() => {
	const a = payRows.alloc.value;
	const notas = payRows.notas.value;
	const kurang = a.totalKurang;
	const transfers = payRows.rowsView.value.filter((r) => r.kind === "transfer" && r.amount > 0);
	const cek = cekTreasury(payRows, money);
	const messages = [];
	if (payRows.note.value) messages.push({ tone: "info", text: payRows.note.value });
	for (const step of blockers.value) {
		messages.push({
			tone: "bad",
			text: __("{0} belum lengkap: {1}", [stepName(step), __(step.problem)]),
			step: step.id,
			stepLabel: stepName(step),
		});
	}
	if (paymentRefusal.value) messages.push({ tone: "bad", text: paymentRefusal.value });
	if (orderBlockReason.value) messages.push({ tone: "bad", text: orderBlockReason.value });
	if (isCodFullyPaid.value) {
		messages.push({ tone: "bad", text: __("Nota sudah lunas. Matikan COD atau kurangi pembayaran di kasir.") });
	}
	if (isSalesOrder.value && lunas.value.reason && lunas.value.kurang > 0) {
		messages.push({ tone: "bad", text: lunas.value.reason });
	}
	if (kurang > 0 && !isCodUnpaid.value && !canComplete.value) {
		messages.push({ tone: "bad", text: __("Masih kurang {0}. Tambah cara bayar atau naikkan nominalnya.", [money(kurang)]) });
	}
	if (!isCodUnpaid.value && kurang <= 0 && payRows.rowsView.value.length) {
		messages.push({
			tone: "ok",
			text: cek.length
				? __("Semua nota lunas. Nota menunggu {0} transfer diterima treasury.", [cek.length])
				: notas.length > 1
					? __("Semua {0} nota lunas.", [notas.length])
					: __("Nota lunas."),
		});
	}
	const noProof = transfers.filter((r) => !r.bukti).length;
	if (kurang <= 0 && noProof) {
		messages.push({ tone: "info", text: __("Foto bukti belum dilampirkan pada {0} transfer. Sebaiknya dilampirkan.", [noProof]) });
	}
	const label = isCodUnpaid.value
		? __("Selesai, bayar di tempat")
		: props.prepaidAmount > 0 && roundCurrency(props.grandTotal) <= 0
			? __("Buat Invoice")
			: cek.length
				? __("Simpan dan tunggu treasury")
				: isSalesOrder.value
					? __("Bayar dan simpan Sales Order")
					: kurang > 0 && props.allowPartialPayment && payRows.paid.value > 0
						? __("Bayar sebagian")
						: notas.length > 1
							? __("Bayar dan cetak {0} struk", [notas.length])
							: __("Bayar dan cetak struk");
	return {
		total: roundCurrency(props.grandTotal),
		paid: payRows.paid.value,
		kurang,
		cod: isCodUnpaid.value,
		kembalian: roundCurrency(a.change + a.kembaliTransfer),
		pindah: pindahTunai(payRows),
		cek,
		fix: fix.value,
		messages,
		payLabel: label,
		busy: props.isSubmitting || uploadingBukti.value,
		canPay: canComplete.value && !props.isSubmitting && !blockers.value.length,
		writeOff: { show: Boolean(canWriteOff.value), on: applyWriteOff.value, amount: remainingAmount.value },
	};
});
</script>

