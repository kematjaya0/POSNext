<template>
	<label :class="['tgl', { 'tgl--on': checked, 'tgl--off': disabled }]">
		<input
			type="checkbox"
			role="switch"
			class="tgl__input"
			:checked="checked"
			:disabled="disabled"
			:aria-checked="checked ? 'true' : 'false'"
			@change="$emit('change', $event.target.checked)"
		/>
		<span class="tgl__track" aria-hidden="true"><span class="tgl__thumb"></span></span>
		<span class="tgl__text"><slot /></span>
	</label>
</template>

<script setup>
defineProps({
	checked: { type: Boolean, default: false },
	disabled: { type: Boolean, default: false },
});
defineEmits(["change"]);
</script>

<style scoped>
.tgl {
	position: relative;
	display: inline-flex;
	align-items: center;
	gap: 12px;
	min-height: 44px;
	cursor: pointer;
	font-weight: 700;
}
.tgl--off {
	cursor: not-allowed;
	opacity: 0.5;
}
.tgl__input {
	position: absolute;
	width: 52px;
	height: 44px;
	margin: 0;
	opacity: 0;
	cursor: inherit;
}
.tgl__track {
	position: relative;
	flex: none;
	width: 48px;
	height: 28px;
	border-radius: 999px;
	background: #b8c0c8;
	transition: background 0.15s;
}
.tgl__thumb {
	position: absolute;
	top: 3px;
	left: 3px;
	width: 22px;
	height: 22px;
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 1px 3px rgb(0 0 0 / 30%);
	transition: transform 0.15s;
}
.tgl--on .tgl__track {
	background: #dc4c31;
}
.tgl--on .tgl__thumb {
	transform: translateX(20px);
}
.tgl__input:focus-visible + .tgl__track {
	outline: 3px solid rgb(220 76 49 / 40%);
	outline-offset: 2px;
}
.tgl__text {
	min-width: 0;
}
</style>
