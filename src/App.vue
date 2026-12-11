<script setup>
import { onLaunch } from '@dcloudio/uni-app';
import { loadConfig } from './lib/api.js';
onLaunch(() => {
  loadConfig().catch(() => {});
});
</script>

<style>
page {
  background: #f6f7f9;
  color: #172d47;
  font-family:
    -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 14px;
}
view,
text,
input,
button,
textarea {
  box-sizing: border-box;
}
button {
  font-family: inherit;
  font-size: 14px;
  margin: 0;
  line-height: 1.45;
  border-radius: 10px;
}
button::after {
  border: 0;
}
button[disabled] {
  opacity: 0.48;
}
input,
textarea {
  font-family: inherit;
  font-size: 14px;
}
.page {
  min-height: 100vh;
  padding-bottom: 100px;
}
.container {
  max-width: 1180px;
  margin: 0 auto;
  padding: 26px 28px;
}
.card {
  background: #fff;
  border: 1px solid #e9edf2;
  border-radius: 18px;
  padding: 24px;
}
.btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 11px 20px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.18s;
}
.btn:active {
  opacity: 0.8;
}
.btn-primary {
  background: #f46a23;
  color: #fff;
}
.btn-dark {
  background: #172d47;
  color: #fff;
}
.btn-outline {
  background: #fff;
  color: #172d47;
  border: 1px solid #dce2e9;
}
.btn-quiet {
  background: #fff3eb;
  color: #df591b;
}
.btn-small {
  min-height: 34px;
  padding: 7px 13px;
  font-size: 12px;
}
.muted {
  color: #8490a0;
}
.section-title {
  font-size: 18px;
  font-weight: 700;
  line-height: 1.5;
}
.row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.tag {
  display: inline-flex;
  align-items: center;
  background: #fff2e8;
  color: #e7601d;
  border-radius: 5px;
  padding: 4px 8px;
  font-size: 11px;
  line-height: 1.4;
}
.field {
  margin-bottom: 18px;
}
.field-label {
  display: block;
  font-size: 13px;
  color: #5f6e80;
  margin-bottom: 9px;
}
.input {
  width: 100%;
  background: #f8f9fb;
  border: 1px solid #e5eaf0;
  border-radius: 9px;
  height: 45px;
  padding: 0 13px;
  color: #172d47;
}
.textarea {
  padding: 12px 13px;
  height: 96px;
}
.empty {
  text-align: center;
  padding: 45px 20px;
  color: #8591a0;
  line-height: 2;
}
.error-banner {
  background: #fff0eb;
  color: #b94620;
  border-radius: 10px;
  padding: 12px 16px;
  margin-bottom: 18px;
  line-height: 1.6;
}
.success-banner {
  background: #eaf8f1;
  color: #26734f;
  border-radius: 10px;
  padding: 12px 16px;
  margin-bottom: 18px;
  line-height: 1.6;
}
.page-heading {
  margin-bottom: 24px;
}
.page-heading .title {
  display: block;
  font-size: 27px;
  font-weight: 750;
  margin-bottom: 8px;
}
.page-heading .subtitle {
  color: #8993a2;
  font-size: 13px;
}
.link {
  color: #e7601d;
  cursor: pointer;
}
.divider {
  height: 1px;
  background: #eef0f4;
  margin: 20px 0;
}
.pill {
  border: 1px solid #e5eaf0;
  border-radius: 8px;
  padding: 9px 16px;
  background: #fff;
  color: #647184;
  font-size: 13px;
}
.pill.active {
  color: #e7601d;
  border-color: #f46a23;
  background: #fff5ee;
}
/* #ifdef H5 */
button:hover {
  filter: brightness(0.98);
}
input:focus,
textarea:focus {
  border-color: #f46a23;
  outline: none;
}
::-webkit-scrollbar {
  width: 5px;
  height: 5px;
}
::-webkit-scrollbar-thumb {
  background: #d5dce5;
  border-radius: 6px;
}
/* #endif */
@media (max-width: 700px) {
  .container {
    padding: 20px 16px;
  }
  .card {
    padding: 18px;
    border-radius: 14px;
  }
  .page-heading .title {
    font-size: 23px;
  }
  .page {
    padding-bottom: 92px;
  }
}
/* Customer pages use larger text and fewer controls than the operations console. */
.page.simple-page {
  font-size: 19px;
  line-height: 1.55;
  color: #1c2c3d;
  padding-bottom: calc(110px + env(safe-area-inset-bottom));
}
.page.simple-page .container {
  max-width: 760px;
  padding: 22px 18px;
}
.page.simple-page .card {
  min-width: 0;
  padding: 22px;
  border-radius: 16px;
}
.page.simple-page button,
.page.simple-page .btn {
  min-height: 48px;
  min-width: 0;
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
.page.simple-page .btn {
  min-height: 54px;
  font-size: 18px;
  line-height: 1.5;
  padding: 12px 18px;
}
.page.simple-page .btn-primary {
  background: #a83b12;
}
.page.simple-page .btn-outline {
  border-color: #8595a7;
}
.page.simple-page .btn-quiet {
  color: #88330f;
}
.page.simple-page .input,
.page.simple-page .textarea {
  min-width: 0;
  font-size: 18px;
  color: #1c2c3d;
  border-color: #8595a7;
}
.page.simple-page .input {
  height: 56px;
}
.page.simple-page .textarea {
  width: 100%;
  min-height: 108px;
  line-height: 1.6;
}
.page.simple-page .field-label {
  font-size: 18px;
  color: #293b4e;
}
.page.simple-page .section-title {
  font-size: 22px;
}
.page.simple-page .page-heading .title {
  font-size: 28px;
}
.page.simple-page .page-heading .subtitle {
  display: block;
  font-size: 18px;
  color: #42536a;
  line-height: 1.7;
}
.page.simple-page .tag {
  font-size: 16px;
  color: #88330f;
}
.page.simple-page .muted,
.page.simple-page .empty {
  color: #42536a;
}
.page.simple-page .error-banner,
.page.simple-page .success-banner {
  font-size: 18px;
}
.page.simple-page .link {
  color: #88330f;
}
.page.simple-page .timeline .event-title {
  font-size: 19px;
  color: #293b4e;
}
.page.simple-page .timeline .latest .event-title {
  color: #88330f;
}
.page.simple-page .timeline .event-time,
.page.simple-page .timeline .event-location {
  font-size: 16px;
  color: #42536a;
}
.page.simple-page .timeline .event-description {
  font-size: 18px;
  color: #33465b;
}
@media (max-width: 420px) {
  .page.simple-page .container {
    padding: 18px 14px;
  }
  .page.simple-page .card {
    padding: 18px;
  }
}
</style>
