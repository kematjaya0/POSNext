<template>
	<nav class="shrink-0" data-test="payment-steps" :aria-label="__('Langkah pembayaran')">
		<ol class="pay-steps" role="tablist">
			<li v-for="(step, index) in steps" :key="step.id" class="pay-steps__item">
				<button
					type="button"
					role="tab"
					:aria-selected="step.id === active"
					:data-step="step.id"
					:data-state="stateOf(step)"
					:class="['pay-step', index === 0 ? 'pay-step--first' : '', index === steps.length - 1 ? 'pay-step--last' : '']"
					@click="$emit('go', step.id)"
				>
					<span class="pay-step__body">
						<span class="pay-step__name">
							<svg
								v-if="step.ok && step.id !== 'bayar'"
								class="pay-step__check"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="3"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<path d="M20 6 9 17l-5-5" />
							</svg>
							<span v-else class="pay-step__no">{{ index + 1 }}</span>
							<span class="pay-step__label">{{ step.raw ? step.label : __(step.label) }}</span>
						</span>
						<span class="pay-step__sum">{{ summaryOf(step) }}</span>
					</span>
				</button>
			</li>
		</ol>
	</nav>
</template>

<script setup>
const props = defineProps({
	steps: { type: Array, required: true },
	active: { type: String, required: true },
});
defineEmits(["go"]);

function stateOf(step) {
	if (step.id === "bayar") return step.ok ? "done" : "plain";
	return step.ok ? "done" : "need";
}

function summaryOf(step) {
	if (step.ok) return step.summary ? __(step.summary) : "";
	if (step.id === "bayar") return step.summary || "";
	return __("Belum: {0}", [__(step.problem)]);
}
</script>

<style scoped>
.pay-steps {
	display: flex;
	margin: 0;
	padding: 0 0 2px;
	list-style: none;
}
.pay-steps__item {
	flex: 1 1 0;
	min-width: 0;
	margin-left: -9px;
}
.pay-steps__item:first-child {
	margin-left: 0;
}
/* Arrow: the outer shape is the border colour, ::before is the fill 2px inside. */
.pay-step {
	--tip: 16px;
	--edge: #c9d0d7;
	--fill: #ffffff;
	--ink: #36414c;
	--sum: #6b7785;
	position: relative;
	display: block;
	width: 100%;
	min-height: 60px;
	padding: 0;
	border: 0;
	text-align: left;
	color: var(--ink);
	background: var(--edge);
	clip-path: polygon(
		0 0,
		calc(100% - var(--tip)) 0,
		100% 50%,
		calc(100% - var(--tip)) 100%,
		0 100%,
		var(--tip) 50%
	);
	cursor: pointer;
}
.pay-step--first {
	clip-path: polygon(0 0, calc(100% - var(--tip)) 0, 100% 50%, calc(100% - var(--tip)) 100%, 0 100%);
}
.pay-step::before {
	content: "";
	position: absolute;
	inset: 2px;
	background: var(--fill);
	clip-path: inherit;
}
.pay-step__body {
	position: relative;
	display: flex;
	flex-direction: column;
	justify-content: center;
	gap: 1px;
	min-height: 60px;
	padding: 6px var(--tip) 6px calc(var(--tip) + 4px);
}
.pay-step--first .pay-step__body {
	padding-left: 14px;
}
.pay-step__name {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 15px;
	font-weight: 700;
	line-height: 1.2;
}
.pay-step__label {
	min-width: 0;
	overflow-wrap: anywhere;
}
.pay-step__no {
	display: inline-flex;
	flex: none;
	align-items: center;
	justify-content: center;
	width: 20px;
	height: 20px;
	border-radius: 999px;
	background: #e3e7eb;
	font-size: 12px;
	font-weight: 700;
}
.pay-step__check {
	flex: none;
	width: 20px;
	height: 20px;
	padding: 3px;
	border-radius: 999px;
	background: #eaf6ee;
	color: #2f8a4e;
}
.pay-step__sum {
	font-size: 13px;
	line-height: 1.25;
	color: var(--sum);
}
.pay-step[data-state="done"] {
	--sum: #2f8a4e;
}
.pay-step[data-state="need"] {
	--edge: #c0392b;
	--sum: #c0392b;
}
.pay-step[data-state="need"] .pay-step__no {
	background: #fdecea;
	color: #c0392b;
}
.pay-step[aria-selected="true"] {
	--edge: #dc4c31;
	--fill: #fdf1ee;
}
.pay-step[aria-selected="true"] .pay-step__no {
	background: #dc4c31;
	color: #fff;
}
.pay-step:focus-visible {
	outline: 3px solid #dc4c31;
	outline-offset: -3px;
}
</style>
