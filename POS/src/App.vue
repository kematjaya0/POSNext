<template>
	<div>
		<router-view :key="translationVersion" />
		<Toast />
		<ConfirmHost />
		<AuthorizationDialog />
	</div>
</template>

<script setup>
import AuthorizationDialog from "@/components/common/AuthorizationDialog.vue";
import ConfirmHost from "@/components/mobile/ConfirmHost.vue";
import Toast from "@/components/common/Toast.vue";
import { translationVersion } from "@/utils/translation";
</script>
