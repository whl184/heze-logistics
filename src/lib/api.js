import { reactive } from 'vue';
import { githubPagesDemoApi } from './github-pages-demo.js';

const storageKey = 'heze-session-v1';
uni.removeStorageSync('heze-shipping-draft');
const saved = uni.getStorageSync(storageKey) || {};
export const session = reactive({
  token: saved.token || '',
  user: saved.user || null,
  config: null,
  unreadCount: 0,
});
const base =
  import.meta.env.VITE_API_BASE_URL ||
  (typeof window !== 'undefined' ? '/api' : 'http://127.0.0.1:3001/api');
const githubPagesDemo = import.meta.env.VITE_GITHUB_PAGES === 'true';
export function resolveAssetUrl(value) {
  const path = typeof value === 'string' ? value.trim() : '';
  if (/^https?:\/\//i.test(path)) return path;
  if (!/^\/(?!\/)/.test(path)) return '';
  const origin = /^https?:\/\/[^/]+/i.exec(base)?.[0] || '';
  return `${origin}${path}`;
}
export function assignSession(token, user) {
  if (session.user?.id !== user?.id) session.unreadCount = 0;
  session.token = token;
  session.user = user;
  uni.setStorageSync(storageKey, { token, user });
}
export function api(path, options = {}) {
  if (githubPagesDemo) {
    return Promise.resolve().then(() => githubPagesDemoApi(path, options));
  }
  const requestToken = session.token;
  return new Promise((resolve, reject) => {
    uni.request({
      url: `${base}${path}`,
      method: options.method || 'GET',
      data: options.data,
      timeout: 15000,
      header: {
        'Content-Type': 'application/json',
        ...(requestToken ? { Authorization: `Bearer ${requestToken}` } : {}),
      },
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve(res.data.data);
        if (res.statusCode === 401 && res.data?.error?.code === 'UNAUTHORIZED' &&
          requestToken && session.token === requestToken) {
          assignSession('', null);
        }
        const error = new Error(res.data?.error?.message || '请求失败，请稍后重试');
        error.code = res.data?.error?.code;
        error.status = res.statusCode;
        reject(error);
      },
      fail() {
        reject(new Error('暂时连不上服务，请检查网络后再试'));
      },
    });
  });
}
export async function loadConfig() {
  session.config = await api('/config');
  return session.config;
}
export async function refreshInbox() {
  const userId = session.user?.id;
  if (session.user?.role !== 'customer') {
    session.unreadCount = 0;
    return;
  }
  try {
    const messages = await api('/notifications');
    if (session.user?.id === userId) session.unreadCount = messages.filter((m) => !m.isRead).length;
  } catch {
    /* Message history remains available on the inbox page. */
  }
}
export async function loginDemo(role = 'customer', persona) {
  const result = await api('/auth/demo', {
    method: 'POST',
    data: { role, persona },
  });
  assignSession(result.token, result.user);
  return result;
}
export async function loginWechat() {
  const login = await new Promise((resolve, reject) =>
    uni.login({ provider: 'weixin', success: resolve, fail: reject }),
  );
  const result = await api('/auth/wechat', {
    method: 'POST',
    data: { code: login.code },
  });
  assignSession(result.token, result.user);
  return result;
}
export async function logout() {
  try {
    if (session.token) await api('/auth/logout', { method: 'POST' });
  } finally {
    assignSession('', null);
  }
}
export function go(path) {
  uni.reLaunch({ url: path });
}
export function toast(message) {
  uni.showToast({ title: String(message), icon: 'none', duration: 2600 });
}
export function confirmAction(title, content) {
  return new Promise((resolve) =>
    uni.showModal({
      title,
      content,
      confirmColor: '#f46a23',
      success: (result) => resolve(result.confirm),
      fail: () => resolve(false),
    }),
  );
}
export function formatMoney(cents = 0) {
  return (Number(cents || 0) / 100).toFixed(2);
}
export function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export const statusLabels = {
  pending_payment: '待付款',
  pending_pickup: '待交件',
  picked_up: '站点已收件',
  in_transit: '运输中',
  delivering: '到站待取',
  delivered: '已签收',
  exception: '异常待处理',
  returning: '退回途中',
  returned: '已退回',
  lost: '已报失结案',
  cancelled: '已取消',
};
export function requireCustomer() {
  if (session.user?.role === 'customer') return true;
  toast('请先登录寄件账号');
  go('/pages/profile/index');
  return false;
}
export function addressLine(address) {
  return address
    ? [address.province, address.city, address.district, address.detail].filter(Boolean).join(' ')
    : '';
}
export function copyText(value) {
  uni.setClipboardData({ data: value, success: () => toast('已复制') });
}
export const shippingDraftKey = (userId) => `heze-shipping-draft:${userId}`;
export async function subscribeForOrder(orderId) {
  if (!session.config?.subscriptionEnabled || !session.config?.subscriptionTemplateId)
    return toast('回首页查包裹，即可查看到站进度');
  const templateId = session.config.subscriptionTemplateId;
  // #ifdef MP-WEIXIN
  try {
    const result = await new Promise((resolve, reject) =>
      uni.requestSubscribeMessage({
        tmplIds: [templateId],
        success: resolve,
        fail: reject,
      }),
    );
    if (result[templateId] !== 'accept') return toast('需要到站提醒时，可在包裹详情里重新开启');
    await api('/subscriptions', {
      method: 'POST',
      data: { templateId, ...(orderId ? { orderId } : {}) },
    });
    toast('已开启一次微信到站提醒');
  } catch (e) {
    toast(e.message || '订阅未完成，请重试');
  }
  return;
  // #endif
  // #ifndef MP-WEIXIN
  toast('回首页查包裹，即可查看到站进度');
  // #endif
}
