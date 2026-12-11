import { AppError } from './domain.js';

const SOURCE_FIELDS = new Set([
  'waybillNo',
  'statusLabel',
  'stationName',
  'routeName',
  'updatedAt',
  'recipientName',
]);
export function createWechatService(config = {}) {
  const appid = config.appid ?? process.env.WECHAT_APP_ID;
  const secret = config.secret ?? process.env.WECHAT_APP_SECRET;
  const templateId = config.templateId ?? process.env.WECHAT_SUBSCRIBE_TEMPLATE_ID;
  const miniprogramState = config.miniprogramState || process.env.WECHAT_MINIPROGRAM_STATE || 'formal';
  const fetchImpl = config.fetchImpl || fetch;
  let fields = config.fields;
  if (!fields) {
    try {
      fields = JSON.parse(process.env.WECHAT_SUBSCRIBE_FIELDS_JSON || '{}');
    } catch {
      fields = {};
    }
  }
  const validFields =
    fields &&
    !Array.isArray(fields) &&
    Object.keys(fields).length > 0 &&
    Object.entries(fields).every(
      ([key, value]) =>
        /^(thing|character_string|time|date|number|amount|phone_number|phrase)\d+$/.test(key) &&
        SOURCE_FIELDS.has(value),
    );
  const enabled = Boolean(
    appid && secret && templateId && validFields && ['developer', 'trial', 'formal'].includes(miniprogramState),
  );
  let cachedToken = null,
    expiresAt = 0,
    tokenPromise = null;
  async function token(force = false) {
    if (!appid || !secret) throw new AppError(503, '尚未配置微信服务', 'WECHAT_NOT_CONFIGURED');
    if (!force && cachedToken && Date.now() < expiresAt) return cachedToken;
    if (tokenPromise) return tokenPromise;
    tokenPromise = (async () => {
      const url = new URL('https://api.weixin.qq.com/cgi-bin/token');
      url.search = new URLSearchParams({
        grant_type: 'client_credential',
        appid,
        secret,
      }).toString();
      const response = await fetchImpl(url, {
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new AppError(502, '微信服务暂时不可用', 'WECHAT_UNAVAILABLE');
      const result = await response.json();
      if (!result.access_token || result.errcode)
        throw new AppError(502, '获取微信访问凭证失败，请检查服务端配置', 'WECHAT_TOKEN_FAILED');
      cachedToken = result.access_token;
      expiresAt = Date.now() + Math.max(60, (result.expires_in || 7200) - 120) * 1000;
      return cachedToken;
    })();
    try {
      return await tokenPromise;
    } finally {
      tokenPromise = null;
    }
  }
  async function post(path, body, retry = true) {
    const accessToken = await token();
    const url = new URL(`https://api.weixin.qq.com${path}`);
    url.searchParams.set('access_token', accessToken);
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new AppError(502, '微信服务暂时不可用', 'WECHAT_UNAVAILABLE');
    const result = await response.json();
    if (retry && [40001, 40014, 42001].includes(result.errcode)) {
      await token(true);
      return post(path, body, false);
    }
    return result;
  }
  return {
    enabled,
    templateId: enabled ? templateId : '',
    fields,
    async verifiedPhone(code) {
      const result = await post('/wxa/business/getuserphonenumber', { code });
      const phone = result.phone_info?.purePhoneNumber;
      if (
        result.errcode !== 0 ||
        !/^1[3-9]\d{9}$/.test(phone || '') ||
        String(result.phone_info?.countryCode) !== '86' ||
        (result.phone_info?.watermark?.appid && result.phone_info.watermark.appid !== appid)
      )
        throw new AppError(
          400,
          '微信手机号授权失效或非中国大陆手机号，请重新授权',
          'WECHAT_PHONE_INVALID',
        );
      return phone;
    },
    payload(order) {
      const values = {
        waybillNo: order.waybillNo,
        statusLabel: order.statusLabel,
        stationName:
          order.status === 'delivering'
            ? order.destinationStationSnapshot?.name || '收货站点'
            : order.stationSnapshot?.name || '寄件站点',
        routeName: order.routeSnapshot?.name || '乡村物流线路',
        recipientName: order.recipient.name,
        updatedAt: new Intl.DateTimeFormat('sv-SE', {
          timeZone: 'Asia/Shanghai',
          dateStyle: 'short',
          timeStyle: 'short',
        }).format(new Date(order.updatedAt)),
      };
      return Object.fromEntries(
        Object.entries(fields || {}).map(([key, source]) => [
          key,
          {
            value: [...String(values[source] || '')]
              .slice(
                0,
                key.startsWith('thing')
                  ? 20
                  : key.startsWith('phrase')
                    ? 5
                    : key.startsWith('character_string')
                      ? 32
                      : 40,
              )
              .join(''),
          },
        ]),
      );
    },
    async send({ openid, templateId: selectedTemplate, orderId, data }) {
      if (!enabled || selectedTemplate !== templateId)
        throw new AppError(503, '微信订阅消息尚未配置完整', 'SUBSCRIPTION_NOT_CONFIGURED');
      return post('/cgi-bin/message/subscribe/send', {
        touser: openid,
        template_id: templateId,
        page: `pages/order-detail/index?id=${encodeURIComponent(orderId)}&notice=arrival`,
        data,
        miniprogram_state: miniprogramState,
        lang: 'zh_CN',
      });
    },
  };
}
