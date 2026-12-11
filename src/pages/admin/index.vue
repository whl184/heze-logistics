<template>
  <view class="ops-page">
    <AppHeader title="运营管理后台" subtitle="每一份托付，都井然有序" />
    <view class="ops-container">
      <OpsAccess v-if="session.user?.role !== 'admin'" role="admin" @ready="loadAll" />
      <template v-else>
        <view class="workspace-top">
          <view>
            <text class="eyebrow">OPERATIONS CENTER</text>
            <text class="workspace-title">运营工作台</text>
            <text class="workspace-subtitle">
              你好，{{ session.user.name }}。掌握业务动态，高效处理每一笔运单。
            </text>
          </view>
          <view class="toolbar">
            <button class="small-button" :disabled="loading" @click="loadAll">
              {{ loading ? '同步中…' : '刷新数据' }}
            </button>
            <button class="small-button" @click="signOut">退出登录</button>
          </view>
        </view>
        <view v-if="error" class="error-banner">
          <text>{{ error }}</text>
          <button class="text-button" @click="loadAll">重试</button>
        </view>
        <view class="ops-tabs">
          <button
            v-for="item in tabs"
            :key="item.id"
            class="tab-button"
            :class="{ active: tab === item.id }"
            @click="tab = item.id"
          >
            {{ item.label }}
            <text v-if="item.id === 'tickets' && openTickets" class="count-dot">
              {{ openTickets }}
            </text>
            <text v-if="item.id === 'staff-applications' && pendingStaffApplications" class="count-dot">
              {{ pendingStaffApplications }}
            </text>
          </button>
        </view>

        <template v-if="tab === 'overview'">
          <view class="metric-grid">
            <view v-for="metric in metrics" :key="metric.label" class="metric-card">
              <view class="metric-head">
                <text>{{ metric.label }}</text>
                <view class="metric-dot" :class="metric.color"></view>
              </view>
              <text class="metric-value">{{ metric.value }}</text>
              <text class="metric-caption">{{ metric.caption }}</text>
            </view>
          </view>
          <view class="overview-grid">
            <view class="panel recent-panel">
              <view class="panel-heading">
                <view>
                  <text class="panel-title">最近运单</text>
                  <text class="panel-note">关注新订单，及时安排到站交件</text>
                </view>
                <button class="text-button" @click="tab = 'orders'">全部运单 →</button>
              </view>
              <view v-if="loading && !orders.length" class="empty-state">正在加载运单…</view>
              <view v-else-if="!recentOrders.length" class="empty-state">
                还没有运单，用户寄件后会显示在这里。
              </view>
              <view
                v-for="order in recentOrders"
                :key="order.id"
                class="recent-row"
                @click="openOrder(order)"
              >
                <view class="parcel-icon"><Icon name="box" :size="22" /></view>
                <view class="recent-main">
                  <text class="order-number">{{ order.waybillNo }}</text>
                  <text class="route-caption">
                    {{ order.sender?.district || order.sender?.city }} →
                    {{ order.recipient?.district || order.recipient?.city }} · {{ order.goods }}
                  </text>
                </view>
                <view class="recent-end">
                  <text class="status-chip" :class="order.status">{{ label(order.status) }}</text>
                  <text class="date-caption">{{ formatDate(order.createdAt) }}</text>
                </view>
              </view>
            </view>
            <view class="panel workload-panel">
              <text class="panel-title">今日待办</text>
              <text class="panel-note">每一个及时回应，都是安心的开始</text>
              <view class="todo-card" @click="openFiltered('pending_pickup')">
                <view>
                  <text class="todo-count">{{ dashboard.pendingPickup || 0 }}</text>
                  <text class="todo-label">待安排收货</text>
                </view>
                <text class="todo-arrow">→</text>
              </view>
              <view class="todo-card blue" @click="tab = 'tickets'">
                <view>
                  <text class="todo-count">{{ openTickets }}</text>
                  <text class="todo-label">待处理售后</text>
                </view>
                <text class="todo-arrow">→</text>
              </view>
              <button class="todo-card staff-todo" @click="tab = 'staff-applications'">
                <view>
                  <text class="todo-count">{{ pendingStaffApplications ?? '—' }}</text>
                  <text class="todo-label">待审核工作账号</text>
                </view>
                <text class="todo-arrow">→</text>
              </button>
              <view class="workload-note">
                <view class="note-dot"></view>
                <text>运单轨迹由运输员和运营人员更新，所有状态变更均会同步给用户。</text>
              </view>
            </view>
          </view>
        </template>

        <template v-if="tab === 'orders'">
          <view class="panel">
            <view class="panel-heading">
              <view>
                <text class="panel-title">运单管理</text>
                <text class="panel-note">共 {{ orders.length }} 笔符合条件的运单</text>
              </view>
            </view>
            <view class="filter-row">
              <input
                v-model="query"
                class="ops-input search-input"
                placeholder="搜索运单号、寄件人或收件人"
                @confirm="loadOrders"
              />
              <picker
                :range="statusOptions"
                range-key="label"
                :value="statusIndex"
                @change="
                  statusIndex = Number($event.detail.value);
                  loadOrders();
                "
              >
                <view class="select-control">
                  {{ statusOptions[statusIndex].label }}
                  <text>⌄</text>
                </view>
              </picker>
              <button
                class="primary-button search-button"
                :disabled="loadingOrders"
                @click="loadOrders"
              >
                {{ loadingOrders ? '查询中…' : '查询运单' }}
              </button>
            </view>
            <view v-if="!orders.length" class="empty-state">
              {{ loadingOrders ? '正在加载运单…' : '没有找到运单，请调整搜索条件。' }}
            </view>
            <view
              v-for="order in orders"
              :key="order.id"
              class="order-row"
              :class="{ selected: selected?.id === order.id }"
              @click="selectOrder(order)"
            >
              <view class="order-col">
                <text class="order-number">{{ order.waybillNo }}</text>
                <text class="date-caption">{{ formatDate(order.createdAt) }}</text>
              </view>
              <view class="route-col">
                <text class="route-primary">
                  {{ order.sender?.district || order.sender?.city }}
                  <text class="route-arrow">→</text>
                  {{ order.recipient?.district || order.recipient?.city }}
                </text>
                <text class="route-caption">
                  {{ order.sender?.name }} → {{ order.recipient?.name }} · {{ order.weight }}kg
                </text>
              </view>
              <view class="assignment-col">
                <text class="route-caption">{{ order.courierName || '尚未分配运输员' }}</text>
                <text class="order-amount">¥{{ formatMoney(order.amountCents) }}</text>
              </view>
              <view class="row-action">
                <text class="status-chip" :class="order.status">{{ label(order.status) }}</text>
                <text class="detail-link">查看详情 →</text>
              </view>
            </view>
          </view>
          <view v-if="selected" class="panel detail-panel">
            <view class="panel-heading">
              <view>
                <text class="panel-title">{{ selected.waybillNo }}</text>
                <text class="panel-note">
                  {{ selected.goods }} · {{ selected.weight }}kg ·
                  {{ selected.service === 'express' ? '加急物流' : '常规物流' }}
                  · ¥{{ formatMoney(selected.amountCents) }}
                </text>
              </view>
              <button class="text-button" @click="selected = null">收起详情 ×</button>
            </view>
            <view class="detail-grid">
              <view class="address-box">
                <text class="address-label">寄件人</text>
                <text class="contact-name">
                  {{ selected.sender?.name }}
                  <text>{{ selected.sender?.phone }}</text>
                </text>
                <text class="address-text">{{ fullAddress(selected.sender) }}</text>
              </view>
              <view class="address-box">
                <text class="address-label">收件人</text>
                <text class="contact-name">
                  {{ selected.recipient?.name }}
                  <text>{{ selected.recipient?.phone }}</text>
                </text>
                <text class="address-text">{{ fullAddress(selected.recipient) }}</text>
              </view>
            </view>
            <view
              v-if="selected.stationSnapshot || selected.routeSnapshot"
              class="village-shipment"
            >
              <text class="action-title">到站发货信息</text>
              <view v-if="selected.stationSnapshot" class="village-detail">
                <text class="village-label">交件站点</text>
                <text class="village-value">{{ selected.stationSnapshot.name }}</text>
                <text class="village-copy">
                  {{
                    [
                      selected.stationSnapshot.province,
                      selected.stationSnapshot.city,
                      selected.stationSnapshot.district,
                      selected.stationSnapshot.address,
                    ]
                      .filter(Boolean)
                      .join(' ')
                  }}
                </text>
                <text class="village-copy">
                  联系人：{{ selected.stationSnapshot.contactName || '联系人待补充' }} ·
                  {{ selected.stationSnapshot.phone || '电话待补充' }}
                </text>
              </view>
              <view v-if="selected.routeSnapshot" class="village-detail">
                <text class="village-label">运输线路</text>
                <text class="village-value">
                  {{ selected.routeSnapshot.name }} · {{ selected.routeSnapshot.origin }} →
                  {{ selected.routeSnapshot.destination }}
                </text>
                <text class="village-copy">
                  {{ selected.routeSnapshot.schedule }} · 始发
                  {{ selected.routeSnapshot.departureTime }} · 司机
                  {{ selected.routeSnapshot.driverName || '姓名待补充' }}
                  {{ selected.routeSnapshot.driverPhone || '电话待补充' }}
                </text>
                <text class="village-copy">
                  {{ (selected.routeSnapshot.stops || []).map((stop) => stop.name).join(' → ') }}
                </text>
              </view>
              <text class="village-note">
                寄件人将包裹送至所选网点，收货确认后发运。此处保留下单时的站点与线路信息。
              </text>
            </view>
            <view
              v-if="selected.destinationStationSnapshot"
              class="village-shipment destination-shipment"
            >
              <text class="action-title">目的地提货站</text>
              <text class="village-value">{{ selected.destinationStationSnapshot.name }}</text>
              <text class="village-copy">
                {{
                  [
                    selected.destinationStationSnapshot.province,
                    selected.destinationStationSnapshot.city,
                    selected.destinationStationSnapshot.district,
                    selected.destinationStationSnapshot.address,
                  ]
                    .filter(Boolean)
                    .join(' ')
                }}
              </text>
              <text class="village-copy">
                联系人：{{ selected.destinationStationSnapshot.contactName || '待补充' }} · 电话：{{
                  selected.destinationStationSnapshot.phone || '待补充'
                }}
              </text>
              <text class="village-note">货物到站后，收件人前往此站点领取。</text>
            </view>
            <ShipmentException :order="selected" @changed="refreshException" />
            <view class="order-meta">
              <text>交件时间：{{ selected.pickupTime || '营业时间内到站交件' }}</text>
              <text>用户备注：{{ selected.remark || '无' }}</text>
              <text>付款方式：{{ selected.paymentMethod === 'cod' ? '到付' : '在线支付' }}</text>
              <text v-if="selected.actualWeight != null">站点实称 {{ selected.actualWeight }} 公斤 · 运费 ¥{{ formatMoney(selected.amountCents) }}</text>
            </view>
            <view v-if="assignableStatuses.includes(selected.status)" class="action-section">
              <text class="action-title">分配运输任务</text>
              <view class="action-fields">
                <picker
                  class="flex-field"
                  :range="couriers"
                  range-key="name"
                  :value="courierIndex"
                  @change="courierIndex = Number($event.detail.value)"
                >
                  <view class="select-control">
                    {{ couriers[courierIndex]?.name || '暂无可用运输员' }}
                    <text>⌄</text>
                  </view>
                </picker>
                <button
                  class="primary-button"
                  :disabled="saving || !couriers.length"
                  @click="assignCourier"
                >
                  {{ saving ? '处理中…' : selected.courierId ? '重新分配' : '分配运输员' }}
                </button>
              </view>
              <text class="helper-text">
                当前运输员：{{
                  selected.courierName || '未分配'
                }}。分配后，运输员可在工作台接收任务。
              </text>
            </view>
            <view v-if="nextStatus(selected.status)" class="action-section">
              <text class="action-title">更新物流进度</text>
              <view class="action-fields">
                <input
                  v-model="eventLocation"
                  class="ops-input flex-field"
                  placeholder="所在网点或城市（必填）"
                  maxlength="80"
                  :disabled="Boolean(handoverLocation(selected))"
                />
                <input
                  v-model="eventDescription"
                  class="ops-input flex-field"
                  placeholder="物流说明（至少2个字）"
                  maxlength="300"
                />
                <button
                  class="primary-button"
                  :disabled="saving || (!selected.courierId && selected.status !== 'pending_pickup')"
                  @click="advanceOrder"
                >
                  确认{{ nextStatus(selected.status).label }}
                </button>
              </view>
              <FulfillmentFields v-model="fulfillment" :order="selected" />
            </view>
            <view v-if="selected.deliveryReceipt" class="action-section">
              <text class="action-title">签收凭证</text>
              <text>{{ selected.deliveryReceipt.receiverName }}在{{ selected.deliveryReceipt.stationName }}签收</text>
              <text>{{ formatDate(selected.deliveryReceipt.signedAt) }} · 经办 {{ selected.deliveryReceipt.operatorName }}</text>
              <text v-if="selected.deliveryReceipt.verificationNote">{{ selected.deliveryReceipt.verificationNote }}</text>
            </view>
            <view class="timeline">
              <view
                v-for="(event, i) in selected.events || []"
                :key="event.id || i"
                class="timeline-item"
              >
                <view class="timeline-dot" :class="{ latest: i === 0 }"></view>
                <view>
                  <text class="event-title">{{ event.title || label(event.status) }}</text>
                  <text class="event-description">
                    {{ event.description }}{{ event.location ? ` · ${event.location}` : '' }}
                  </text>
                  <text class="date-caption">{{ formatDate(event.createdAt) }}</text>
                </view>
              </view>
            </view>
          </view>
        </template>

        <template v-if="tab === 'tickets'">
          <view class="panel">
            <view class="panel-heading">
              <view>
                <text class="panel-title">售后服务</text>
                <text class="panel-note">及时回应用户的问题，处理结果会同步到用户服务记录。</text>
              </view>
              <button class="text-button" @click="loadTickets">刷新</button>
            </view>
            <view v-if="!tickets.length" class="empty-state">暂无售后工单。</view>
            <view v-for="ticket in tickets" :key="ticket.id" class="ticket-card">
              <view class="ticket-head">
                <text class="ticket-title">{{ ticket.type || '咨询反馈' }}</text>
                <text class="status-chip" :class="{ delivered: ticket.status === 'resolved' }">
                  {{
                    ticket.status === 'resolved'
                      ? '已解决'
                      : ticket.status === 'processing'
                        ? '处理中'
                        : '待处理'
                  }}
                </text>
              </view>
              <text class="ticket-content">{{ ticket.content }}</text>
              <text class="date-caption">
                {{ ticket.phone || '未留电话' }} · {{ formatDate(ticket.createdAt)
                }}{{ ticket.orderId ? ` · 关联订单 ${ticket.orderId}` : '' }}
              </text>
              <view v-if="ticket.reply" class="ticket-reply">已回复：{{ ticket.reply }}</view>
              <textarea
                v-model="replies[ticket.id]"
                class="ops-textarea"
                placeholder="填写给用户的处理意见或回复"
                maxlength="1000"
                :auto-height="true"
              />
              <view class="ticket-actions">
                <button
                  class="small-button"
                  :disabled="saving"
                  @click="replyTicket(ticket, 'processing')"
                >
                  标记处理中
                </button>
                <button
                  class="primary-button"
                  :disabled="saving"
                  @click="replyTicket(ticket, 'resolved')"
                >
                  回复并解决
                </button>
              </view>
            </view>
          </view>
        </template>

        <template v-if="tab === 'pricing'">
          <view class="panel pricing-panel">
            <text class="panel-title">运价设置</text>
            <text class="panel-note">
              运价按人民币“元”填写。调整仅影响新订单，已下单的费用保持不变。
            </text>
            <view class="pricing-notice">
              常规物流：按省内 / 跨省计费；加急物流：使用独立首重、续重价格。首重 1kg，续重不足 1kg
              按 1kg 计算。
            </view>
            <view class="pricing-grid">
              <view v-for="field in priceFields" :key="field.key" class="price-field">
                <text>{{ field.label }}</text>
                <view class="price-input-wrap">
                  <text>¥</text>
                  <input
                    v-model="priceForm[field.key]"
                    type="digit"
                    class="price-input"
                    placeholder="0.00"
                    maxlength="10"
                  />
                  <text class="price-unit">{{ field.unit }}</text>
                </view>
              </view>
            </view>
            <button
              class="primary-button save-price"
              :disabled="saving || !pricingLoaded"
              @click="savePricing"
            >
              {{ saving ? '保存中…' : '保存运价配置' }}
            </button>
          </view>
        </template>
        <template v-if="tab === 'routes'">
          <view class="panel">
            <view class="panel-heading">
              <view>
                <text class="panel-title">乡村运输线路</text>
                <text class="panel-note">
                  维护村镇经停点、班次和联系人。用户可按目的地找到线路并到站发货。
                </text>
              </view>
              <button class="small-button" :disabled="!routesLoaded || saving" @click="addRoute">
                ＋ 新增线路
              </button>
            </view>
            <view class="route-management-note">
              每条线路至少包含 2 个经停点，且至少在末站前关联 1
              个已保存的服务网点，才能供用户选择交件。修改经停点前，请先在“服务网点”保存真实营业信息。
            </view>
            <view v-if="!routes.length" class="empty-state">
              暂无运输线路。新增线路、填写经停点并保存后，用户即可查询。
            </view>
            <view v-for="(route, routeIndex) in routes" :key="route.id" class="route-editor">
              <view class="station-head">
                <view>
                  <text class="action-title">{{ route.name || `新线路 ${routeIndex + 1}` }}</text>
                  <text class="panel-note">
                    {{ route.origin || '始发地' }} → {{ route.destination || '目的地' }} ·
                    {{ route.stops.length }} 个经停点
                  </text>
                </view>
                <button
                  class="text-button remove-link"
                  :disabled="saving"
                  @click="removeRoute(routeIndex)"
                >
                  移除线路
                </button>
              </view>
              <view class="route-fields">
                <view class="team-field route-wide">
                  <text>线路名称</text>
                  <input
                    v-model="route.name"
                    class="ops-input"
                    placeholder="例如：曹县—定陶—牡丹区专线"
                    maxlength="80"
                  />
                </view>
                <view class="team-field">
                  <text>始发地</text>
                  <input
                    v-model="route.origin"
                    class="ops-input"
                    placeholder="例如：曹县青菏街道"
                    maxlength="80"
                  />
                </view>
                <view class="team-field">
                  <text>目的地</text>
                  <input
                    v-model="route.destination"
                    class="ops-input"
                    placeholder="例如：菏泽市牡丹区"
                    maxlength="80"
                  />
                </view>
                <view class="team-field route-wide">
                  <text>预约方式</text>
                  <picker
                    :range="routeBookingModes"
                    range-key="label"
                    :value="route.bookingMode === 'by_request' ? 1 : 0"
                    @change="route.bookingMode = routeBookingModes[Number($event.detail.value)].id"
                  >
                    <view class="select-control">
                      {{ route.bookingMode === 'by_request' ? '预约排班' : '固定班次' }}
                      <text>⌄</text>
                    </view>
                  </picker>
                  <text v-if="route.bookingMode === 'by_request'" class="route-help">
                    收到寄件申请后，由运营安排交件日期和站点。
                  </text>
                </view>
                <view class="team-field">
                  <text>{{ route.bookingMode === 'by_request' ? '始发时间（可选）' : '始发时间' }}</text>
                  <input
                    v-model="route.departureTime"
                    class="ops-input"
                    placeholder="例如：08:00"
                    maxlength="30"
                  />
                </view>
                <view class="team-field">
                  <text>{{ route.bookingMode === 'by_request' ? '班次说明（可选）' : '运行班次 / 日期' }}</text>
                  <input
                    v-model="route.schedule"
                    class="ops-input"
                    placeholder="例如：每天一班，节假日电话确认"
                    maxlength="100"
                  />
                </view>
                <view class="team-field">
                  <text>司机 / 运输员姓名</text>
                  <input
                    v-model="route.driverName"
                    class="ops-input"
                    placeholder="司机或线路负责人姓名"
                    maxlength="30"
                  />
                </view>
                <view class="team-field">
                  <text>司机联系电话</text>
                  <input
                    v-model="route.driverPhone"
                    class="ops-input"
                    placeholder="11位手机号码"
                    :type="digitStringType" inputmode="numeric"
                    maxlength="11"
                  />
                </view>
                <view class="team-field">
                  <text>车辆号牌</text>
                  <input
                    v-model="route.vehicleNo"
                    class="ops-input"
                    placeholder="例如：鲁R·A1234"
                    maxlength="30"
                  />
                </view>
                <view class="team-field">
                  <text>车辆定位账号</text>
                  <picker
                    :range="trackingCouriers"
                    range-key="name"
                    :value="trackingCourierIndex(route)"
                    @change="route.trackingCourierId = trackingCouriers[Number($event.detail.value)]?.id"
                  >
                    <view class="ops-input">{{ trackingCouriers[trackingCourierIndex(route)]?.name || '未开启定位' }}</view>
                  </picker>
                </view>
                <view class="team-field">
                  <text>价格说明</text>
                  <input
                    v-model="route.priceNote"
                    class="ops-input"
                    placeholder="例如：小件12元起，实际按重量计价"
                    maxlength="200"
                  />
                </view>
              </view>
              <view class="team-field route-wide">
                <text>地图线路坐标（选填）</text>
                <textarea
                  v-model="route.mapPathText"
                  class="ops-input"
                  auto-height
                  :maxlength="30000"
                  placeholder="每行一组纬度,经度，例如 35.2473,115.4402"
                />
                <text class="route-help">使用 GCJ-02 坐标，沿行驶方向依次填写。留空时用地图上已配置的站点连线示意。</text>
              </view>
              <view class="route-fields">
                <view class="team-field route-wide">
                  <text>{{ route.bookingMode === 'by_request' ? '每周可安排日期' : '每周发车日' }}</text>
                  <checkbox-group @change="setRouteWeekdays(route, $event.detail.value)">
                    <label v-for="(label, index) in routeWeekdayNames" :key="label" class="weekday-choice">
                      <checkbox :value="String(index + 1)" :checked="route.serviceWeekdays.includes(index + 1)" />
                      <text>{{ label }}</text>
                    </label>
                  </checkbox-group>
                </view>
                <view class="team-field">
                  <text>当天交件截止（可选）</text>
                  <input
                    v-model="route.cutoffTime"
                    class="ops-input"
                    placeholder="如 07:30，默认发车时间"
                    maxlength="5"
                  />
                </view>
                <view class="team-field route-wide">
                  <text>停班日期（可选）</text>
                  <textarea
                    v-model="route.closedDatesText"
                    class="ops-input"
                    placeholder="如 2026-12-01，一行一个日期"
                    :maxlength="5000"
                  />
                </view>
              </view>
              <view class="route-active-control" @click="route.active = !route.active">
                <view class="cod-box" :class="{ checked: route.active }">
                  {{ route.active ? '✓' : '' }}
                </view>
                <text>
                  {{
                    route.active
                      ? (route.bookingMode === 'by_request' ? '线路已启用，可用于安排寄件申请' : '线路已启用，可选择班次寄件')
                      : '线路已停用：保存后不再接受新寄件'
                  }}
                </text>
              </view>
              <view class="stops-heading">
                <text class="action-title">沿途经停点</text>
                <button
                  class="small-button"
                  :disabled="saving || route.stops.length >= 40"
                  @click="addStop(route)"
                >
                  ＋ 添加经停点
                </button>
              </view>
              <view
                v-for="(stop, stopIndex) in route.stops"
                :key="`${route.id}-${stopIndex}`"
                class="stop-editor"
              >
                <view class="stop-heading">
                  <view class="stop-position">{{ stopIndex + 1 }}</view>
                  <text>{{ stop.name || '待填写经停点' }}</text>
                  <button
                    class="text-button remove-link"
                    :disabled="saving || route.stops.length <= 2"
                    @click="removeStop(route, stopIndex)"
                  >
                    删除
                  </button>
                </view>
                <view class="route-fields">
                  <view class="team-field route-wide">
                    <text>关联村镇服务网点</text>
                    <picker
                      :range="stationOptions"
                      range-key="name"
                      :value="stationIndex(stop.stationId)"
                      @change="linkStopToStation(stop, route, Number($event.detail.value))"
                    >
                      <view class="select-control">
                        {{ stationOptions[stationIndex(stop.stationId)].name }}
                        <text>⌄</text>
                      </view>
                    </picker>
                  </view>
                  <view class="team-field">
                    <text>经停点名称</text>
                    <input
                      v-model="stop.name"
                      class="ops-input"
                      placeholder="例如：曹县青菏寄件站"
                      maxlength="80"
                    />
                  </view>
                  <view class="team-field">
                    <text>{{ route.bookingMode === 'by_request' ? '预计到达时间（可选）' : '预计到达时间' }}</text>
                    <input
                      v-model="stop.arrivalTime"
                      class="ops-input"
                      placeholder="例如：08:00 或 约10:30"
                      maxlength="30"
                    />
                  </view>
                  <view class="team-field route-wide">
                    <text>具体停靠地址</text>
                    <input
                      v-model="stop.address"
                      class="ops-input"
                      placeholder="村、镇、街道或地标，方便用户找到交件点"
                      maxlength="160"
                    />
                  </view>
                  <view class="team-field">
                    <text>经停点联系人</text>
                    <input
                      v-model="stop.contactName"
                      class="ops-input"
                      placeholder="站点或车辆联系人姓名"
                      maxlength="30"
                    />
                  </view>
                  <view class="team-field">
                    <text>经停点联系电话</text>
                    <input
                      v-model="stop.phone"
                      class="ops-input"
                      placeholder="手机或座机号码"
                      maxlength="20"
                    />
                  </view>
                </view>
              </view>
            </view>
            <button
              class="primary-button save-stations"
              :disabled="saving || !routesLoaded"
              @click="saveRoutes"
            >
              {{ saving ? '保存中…' : '保存全部运输线路' }}
            </button>
          </view>
        </template>
        <template v-if="tab === 'team'">
          <StationAccounts :stations="stations" />
          <view class="team-grid">
            <view class="panel">
              <text class="panel-title">运输员团队</text>
              <text class="panel-note">已创建的工作账号可登录运输员端，并接收调度任务。</text>
              <view v-if="!couriers.length" class="empty-state">
                暂无运输员，请先创建工作账号。
              </view>
              <view v-for="courier in couriers" :key="courier.id" class="team-row">
                <view class="team-avatar"><Icon name="user" :size="22" /></view>
                <view>
                  <text class="contact-name">{{ courier.name }}</text>
                  <text class="date-caption">{{ courier.phone }}</text>
                </view>
                <text class="team-role">运输员</text>
              </view>
            </view>
            <view class="panel">
              <text class="panel-title">新增工作账号</text>
              <text class="panel-note">请为每位运输员分配独立账号，密码至少 12 位。</text>
              <view class="team-field">
                <text>姓名</text>
                <input
                  v-model="courierForm.name"
                  class="ops-input"
                  placeholder="运输员姓名"
                  maxlength="30"
                />
              </view>
              <view class="team-field">
                <text>联系电话</text>
                <input
                  v-model="courierForm.phone"
                  class="ops-input"
                  placeholder="11位手机号码"
                  :type="digitStringType" inputmode="numeric"
                  maxlength="11"
                />
              </view>
              <view class="team-field">
                <text>工作账号</text>
                <input
                  v-model="courierForm.username"
                  class="ops-input"
                  placeholder="3–40位字母、数字、下划线或短横线"
                  maxlength="40"
                />
              </view>
              <view class="team-field">
                <text>登录密码</text>
                <input
                  v-model="courierForm.password"
                  class="ops-input"
                  placeholder="至少12位，建议组合字母、数字和符号"
                  password
                  maxlength="200"
                />
              </view>
              <button
                class="primary-button create-account"
                :disabled="saving"
                @click="createCourier"
              >
                {{ saving ? '创建中…' : '创建运输员账号' }}
              </button>
            </view>
          </view>
        </template>
        <AdManager v-if="tab === 'banners'" />
        <CodCollections v-if="tab === 'collections'" />
        <NotificationOutbox v-if="tab === 'notifications'" />
        <StaffApplicationReview
          v-if="tab === 'staff-applications'"
          @pending-count="pendingStaffApplications = $event"
          @reviewed="refreshStaffAccounts"
        />
        <ShippingRequestsAdmin
          v-if="tab === 'shipping-requests'"
          @configure="tab = $event"
          @open-order="openOrder({ id: $event })"
        />
        <template v-if="tab === 'stations'">
          <view class="panel">
            <view class="panel-heading">
              <view>
                <text class="panel-title">服务网点</text>
                <text class="panel-note">
                  维护真实营业地址和联系电话，保存后会同步至用户服务中心。
                </text>
              </view>
              <button class="small-button" :disabled="!stationsLoaded" @click="addStation">
                ＋ 新增网点
              </button>
            </view>
            <StationImporter
              :stations="stations"
              :disabled="saving || !stationsLoaded"
              @append="appendImportedStations"
            />
            <view class="station-search">
              <input
                v-model="stationQuery"
                class="ops-input"
                placeholder="搜站名、街道、电话或目的地"
                maxlength="100"
              />
              <button v-if="stationQuery" class="small-button" @click="stationQuery = ''">
                清空
              </button>
            </view>
            <text class="panel-note station-count">
              共 {{ stations.length }} 个网点，找到 {{ filteredStations.length }} 个，当前显示
              {{ visibleStations.length }} 个。
            </text>
            <view v-if="!stations.length" class="empty-state">
              还没有服务网点，点击“新增网点”开始配置。
            </view>
            <view v-else-if="!filteredStations.length" class="empty-state">
              没有找到匹配网点，请换个关键词。
            </view>
            <view v-for="station in visibleStations" :key="station.id" class="station-editor">
              <view class="station-head">
                <text class="action-title">{{ station.name || '新网点' }}</text>
                <button class="text-button remove-link" @click="removeStation(station.id)">
                  移除网点
                </button>
              </view>
              <view
                class="route-active-control"
                @click="!saving && (station.directoryOnly = !station.directoryOnly)"
              >
                <view class="cod-box" :class="{ checked: station.directoryOnly }">
                  {{ station.directoryOnly ? '✓' : '' }}
                </view>
                <text>仅作电话通讯录；核实站点并配置运输线路后，可关闭此项开通在线寄件。</text>
              </view>
              <view class="station-fields">
                <view class="team-field">
                  <text>网点名称</text>
                  <input
                    v-model="station.name"
                    class="ops-input"
                    placeholder="例如：菏泽牡丹区服务站"
                    maxlength="80"
                  />
                </view>
                <view class="team-field">
                  <text>站点联系人</text>
                  <input
                    v-model="station.contactName"
                    class="ops-input"
                    placeholder="负责收货和咨询的联系人"
                    maxlength="30"
                  />
                </view>
                <view class="team-field">
                  <text>联系电话</text>
                  <input
                    v-model="station.phone"
                    class="ops-input"
                    placeholder="手机或座机号码"
                    maxlength="20"
                  />
                </view>
                <view class="team-field">
                  <text>省 / 直辖市</text>
                  <input
                    v-model="station.province"
                    class="ops-input"
                    placeholder="山东省"
                    maxlength="30"
                  />
                </view>
                <view class="team-field">
                  <text>城市</text>
                  <input
                    v-model="station.city"
                    class="ops-input"
                    placeholder="菏泽市"
                    maxlength="30"
                  />
                </view>
                <view class="team-field">
                  <text>区县</text>
                  <input
                    v-model="station.district"
                    class="ops-input"
                    placeholder="牡丹区"
                    maxlength="30"
                  />
                </view>
                <view class="team-field">
                  <text>营业时间</text>
                  <input
                    v-model="station.hours"
                    class="ops-input"
                    placeholder="例如：08:00–20:00"
                    maxlength="60"
                  />
                </view>
                <view class="team-field station-wide">
                  <text>详细地址</text>
                  <input
                    v-model="station.address"
                    class="ops-input"
                    placeholder="街道、门牌号与楼层"
                    maxlength="160"
                  />
                </view>
                <template v-if="!station.directoryOnly">
                  <view class="team-field">
                    <text>地图纬度（GCJ-02）</text>
                    <input v-model="station.latitude" class="ops-input" inputmode="decimal" placeholder="例如 35.2473" />
                  </view>
                  <view class="team-field">
                    <text>地图经度（GCJ-02）</text>
                    <input v-model="station.longitude" class="ops-input" inputmode="decimal" placeholder="例如 115.4402" />
                  </view>
                </template>
                <view class="team-field station-wide">
                  <text>提供服务（用逗号分隔，最多10项）</text>
                  <input
                    v-model="station.servicesText"
                    class="ops-input"
                    placeholder="寄件，自提，大件寄送"
                    maxlength="300"
                  />
                </view>
                <template
                  v-if="
                    station.directoryOnly ||
                    station.sourceUrl ||
                    station.sourceName ||
                    station.sourceDate ||
                    station.checkedAt
                  "
                >
                  <view class="team-field station-wide">
                    <text>其他联系电话（用逗号分隔）</text>
                    <input
                      v-model="station.phonesText"
                      class="ops-input"
                      placeholder="手机号或带0530区号的座机"
                      maxlength="500"
                    />
                  </view>
                  <view class="team-field station-wide">
                    <text>经营目的地（用逗号分隔）</text>
                    <input
                      v-model="station.destinationsText"
                      class="ops-input"
                      placeholder="例如：济南，郑州"
                      maxlength="2000"
                    />
                  </view>
                  <view class="team-field station-wide">
                    <text>资料来源名称</text>
                    <input
                      v-model="station.sourceName"
                      class="ops-input"
                      placeholder="例如：德邦快递官网"
                      maxlength="80"
                    />
                  </view>
                  <view class="team-field station-wide">
                    <text>资料来源链接</text>
                    <input
                      v-model="station.sourceUrl"
                      class="ops-input"
                      placeholder="来源网页地址"
                      maxlength="2048"
                    />
                  </view>
                  <view class="team-field">
                    <text>资料发布日期</text>
                    <input
                      v-model="station.sourceDate"
                      class="ops-input"
                      placeholder="原文发布日期，未知请留空"
                      maxlength="40"
                    />
                  </view>
                  <view class="team-field">
                    <text>资料查询日期</text>
                    <input
                      v-model="station.checkedAt"
                      class="ops-input"
                      placeholder="例如：2026-10-31"
                      maxlength="10"
                    />
                  </view>
                  <view class="team-field station-wide">
                    <text>来源说明与待核实事项</text>
                    <input
                      v-model="station.sourceNote"
                      class="ops-input"
                      placeholder="保留原始资料出处，实际寄件前请电话确认"
                      maxlength="1000"
                    />
                  </view>
                </template>
              </view>
            </view>
            <button
              v-if="visibleStations.length < filteredStations.length"
              class="small-button show-more-stations"
              @click="stationDisplayCount += 20"
            >
              再看20条（还有 {{ filteredStations.length - visibleStations.length }} 条）
            </button>
            <button
              class="primary-button save-stations"
              :disabled="saving || !stationsLoaded"
              @click="saveStations"
            >
              {{ saving ? '保存中…' : '保存全部网点' }}
            </button>
          </view>
        </template>
        <view class="workspace-footer">
          <text>菏泽乡运通运营中心</text>
          <button class="text-button" @click="go('/pages/index/index')">返回用户首页 →</button>
        </view>
      </template>
    </view>
  </view>
</template>

<script setup>
import { digitStringType } from '../../lib/inputs.js';
import { ref, reactive, computed, nextTick, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import Icon from '../../components/Icon.vue';
import OpsAccess from '../../components/OpsAccess.vue';
import AdManager from '../../components/AdManager.vue';
import NotificationOutbox from '../../components/NotificationOutbox.vue';
import ShippingRequestsAdmin from '../../components/ShippingRequestsAdmin.vue';
import StationImporter from '../../components/StationImporter.vue';
import FulfillmentFields from '../../components/FulfillmentFields.vue';
import CodCollections from '../../components/CodCollections.vue';
import ShipmentException from '../../components/ShipmentException.vue';
import StationAccounts from '../../components/StationAccounts.vue';
import StaffApplicationReview from '../../components/StaffApplicationReview.vue';
import {
  api,
  session,
  logout,
  formatMoney,
  statusLabels,
  formatDate,
  go,
  toast,
  confirmAction,
} from '../../lib/api.js';

const tab = ref('overview');
const tabs = [
  { id: 'overview', label: '业务概览' },
  { id: 'orders', label: '运单管理' },
  { id: 'shipping-requests', label: '寄件需求' },
  { id: 'collections', label: '到付对账' },
  { id: 'routes', label: '运输线路' },
  { id: 'stations', label: '村镇网点' },
  { id: 'banners', label: '首页广告' },
  { id: 'notifications', label: '微信提醒' },
  { id: 'tickets', label: '售后工单' },
  { id: 'pricing', label: '运价设置' },
  { id: 'team', label: '运输员和站点人员' },
  { id: 'staff-applications', label: '账号审核' },
];
const stationQuery = ref('');
const stationDisplayCount = ref(20);
const dashboard = ref({});
const orders = ref([]);
const couriers = ref([]);
const trackingCouriers = computed(() => [{ id: undefined, name: '未开启定位' }, ...couriers.value]);
const trackingCourierIndex = (route) =>
  Math.max(0, trackingCouriers.value.findIndex(({ id }) => id === route.trackingCourierId));
const pendingStaffApplications = ref(null);
const tickets = ref([]);
const selected = ref(null);
const query = ref('');
const statusIndex = ref(0);
const courierIndex = ref(0);
const loading = ref(false);
const loadingOrders = ref(false);
const saving = ref(false);
const error = ref('');
const eventLocation = ref('');
const eventDescription = ref('');
const fulfillment = ref({});
const assignableStatuses = ['pending_pickup', 'picked_up', 'in_transit', 'delivering', 'exception', 'returning'];
const replies = reactive({});
const priceForm = reactive({});
const pricingLoaded = ref(false);
const courierForm = reactive({
  name: '',
  phone: '',
  username: '',
  password: '',
});
const stations = ref([]);
const stationsLoaded = ref(false);
const filteredStations = computed(() => {
  const keyword = stationQuery.value.trim().toLowerCase();
  if (!keyword) return stations.value;
  return stations.value.filter((station) =>
    [
      station.name,
      station.province,
      station.city,
      station.district,
      station.address,
      station.contactName,
      station.phone,
      station.phonesText,
      station.destinationsText,
      ...(station.phones || []),
      ...(station.destinations || []),
    ]
      .join(' ')
      .toLowerCase()
      .includes(keyword),
  );
});
const visibleStations = computed(() => filteredStations.value.slice(0, stationDisplayCount.value));
watch(stationQuery, () => {
  stationDisplayCount.value = 20;
});
const routes = ref([]);
const routesLoaded = ref(false);
const stationsRevision = ref('');
const routesRevision = ref('');
const routeWeekdayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const allRouteWeekdays = [1, 2, 3, 4, 5, 6, 7];
const routeBookingModes = [
  { id: 'fixed', label: '固定班次' },
  { id: 'by_request', label: '预约排班' },
];
const routeForEditor = (route) => ({
  ...route,
  bookingMode: route.bookingMode || 'fixed',
  cutoffTime: route.cutoffTime || '',
  closedDatesText: (route.closedDates || []).join('\n'),
  mapPathText: (route.mapPath || []).map(({ latitude, longitude }) => `${latitude},${longitude}`).join('\n'),
  serviceWeekdays: route.serviceWeekdays || [...allRouteWeekdays],
});
function setRouteWeekdays(route, values) {
  route.serviceWeekdays = values.map(Number).sort((a, b) => a - b);
}
const stationOptions = computed(() => [
  { id: '', name: '不关联网点（手动填写）' },
  ...stations.value.filter((station) => station.id && station.name && !station.directoryOnly),
]);
const stationIndex = (id) =>
  Math.max(
    0,
    stationOptions.value.findIndex((station) => station.id === id),
  );
const statusOptions = [
  { value: '', label: '全部状态' },
  { value: 'pending_payment', label: '待付款' },
  { value: 'pending_pickup', label: '待交件' },
  { value: 'picked_up', label: '站点已收件' },
  { value: 'in_transit', label: '运输中' },
  { value: 'delivering', label: '到站待取' },
  { value: 'delivered', label: '已签收' },
  { value: 'cancelled', label: '已取消' },
  { value: 'exception', label: '异常待处理' },
  { value: 'returning', label: '退回途中' },
  { value: 'returned', label: '已退回' },
  { value: 'lost', label: '已报失结案' },
];
const transitions = {
  pending_pickup: { status: 'picked_up', label: '站点已收件' },
  picked_up: { status: 'in_transit', label: '运输中' },
  in_transit: { status: 'delivering', label: '到站待取' },
  delivering: { status: 'delivered', label: '已签收' },
};
const priceFields = [
  { key: 'sameProvinceBaseCents', label: '省内 · 首重', unit: '/ 1kg' },
  { key: 'sameProvinceExtraCents', label: '省内 · 续重', unit: '/ kg' },
  { key: 'crossProvinceBaseCents', label: '跨省 · 首重', unit: '/ 1kg' },
  { key: 'crossProvinceExtraCents', label: '跨省 · 续重', unit: '/ kg' },
  { key: 'expressBaseCents', label: '加急物流 · 首重', unit: '/ 1kg' },
  { key: 'expressExtraCents', label: '加急物流 · 续重', unit: '/ kg' },
];
const openTickets = computed(() => tickets.value.filter((t) => t.status !== 'resolved').length);
const recentOrders = computed(() => (dashboard.value.recentOrders || orders.value).slice(0, 5));
const metrics = computed(() => [
  {
    label: '累计运单',
    value: dashboard.value.totalOrders || 0,
    caption: `今日新增 ${dashboard.value.ordersToday || 0} 单`,
    color: 'orange',
  },
  {
    label: '待到站交件',
    value: dashboard.value.pendingPickup || 0,
    caption: '及时调度，让等待更少',
    color: 'amber',
  },
  {
    label: '运输途中',
    value: dashboard.value.inTransit || 0,
    caption: '含站点已收件、运输中和到站待取',
    color: 'blue',
  },
  {
    label: '累计实收',
    value: `¥${formatMoney(dashboard.value.totalRevenueCents || 0)}`,
    caption: `已签收 ${dashboard.value.delivered || 0} 单`,
    color: 'green',
  },
]);
const label = (status) => statusLabels[status] || status;
const validContactPhone = (phone, allowEmpty = false) =>
  Boolean(allowEmpty && !phone) || /^[-\d]{5,20}$/.test(phone);
const validDriverPhone = (phone, allowEmpty = false) =>
  Boolean(allowEmpty && !phone) || /^1[3-9]\d{9}$/.test(phone);
const fullAddress = (a) =>
  a ? [a.province, a.city, a.district, a.detail].filter(Boolean).join(' ') : '';
const nextStatus = (status) => transitions[status];

async function loadOrders() {
  loadingOrders.value = true;
  try {
    orders.value = await api(
      `/orders?status=${statusOptions[statusIndex.value].value}&q=${encodeURIComponent(query.value.trim())}`,
    );
  } catch (err) {
    error.value = err.message || '运单加载失败。';
  } finally {
    loadingOrders.value = false;
  }
}
async function loadTickets() {
  try {
    tickets.value = await api('/admin/tickets');
  } catch (err) {
    error.value = err.message || '工单加载失败。';
  }
}
async function refreshStaffAccounts(decision) {
  if (decision !== 'approved') return;
  try {
    couriers.value = await api('/admin/couriers');
    if (selected.value?.courierId)
      courierIndex.value = Math.max(0, couriers.value.findIndex((courier) => courier.id === selected.value.courierId));
  } catch (e) {
    error.value = e.message || '工作账号列表加载失败。';
  }
}
async function loadAll() {
  if (session.user?.role !== 'admin' || loading.value) return;
  loading.value = true;
  error.value = '';
  const results = await Promise.allSettled([
    api('/config').then((data) => {
      session.config = data;
    }),
    api('/admin/dashboard').then((data) => {
      dashboard.value = data;
    }),
    api('/admin/staff-applications?status=pending&page=1').then(({ total }) => {
      pendingStaffApplications.value = total;
    }),
    loadOrders(),
    api('/admin/couriers').then((data) => {
      couriers.value = data;
    }),
    loadTickets(),
    api('/admin/pricing').then((data) => {
      priceFields.forEach((field) => {
        priceForm[field.key] = formatMoney(data[field.key]);
      });
      pricingLoaded.value = true;
    }),
    api('/admin/stations?format=versioned').then(({ items, revision }) => {
      stationsRevision.value = revision;
      stations.value = items.map((station) => ({
        ...station,
        servicesText: (station.services || []).join('，'),
        phonesText: (station.phones || []).filter((phone) => phone !== station.phone).join('，'),
        destinationsText: (station.destinations || []).join('，'),
      }));
      stationsLoaded.value = true;
    }),
    api('/admin/routes?format=versioned').then(({ items, revision }) => {
      routesRevision.value = revision;
      routes.value = items.map(routeForEditor);
      routesLoaded.value = true;
    }),
  ]);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) error.value = failed.reason?.message || '部分数据加载失败，请刷新重试。';
  loading.value = false;
}
function openFiltered(status) {
  tab.value = 'orders';
  statusIndex.value = Math.max(
    0,
    statusOptions.findIndex((o) => o.value === status),
  );
  loadOrders();
}
async function refreshException() {
  if (selected.value) await selectOrder(selected.value);
  await loadOrders();
}
function openOrder(order) {
  tab.value = 'orders';
  selectOrder(order);
}
function handoverLocation(order) {
  if (order.status === 'pending_pickup') return order.stationSnapshot?.name;
  if (['in_transit', 'delivering'].includes(order.status)) return order.destinationStationSnapshot?.name;
  return '';
}

async function selectOrder(order) {
  try {
    selected.value = await api(`/orders/${order.id}`);
    courierIndex.value = Math.max(
      0,
      couriers.value.findIndex((c) => c.id === selected.value.courierId),
    );
    eventLocation.value = handoverLocation(selected.value) || selected.value.stationSnapshot?.name || selected.value.sender?.city || '';
    eventDescription.value = '';
    fulfillment.value = {};
    await nextTick();
    uni.pageScrollTo({ selector: '.detail-panel', duration: 180 });
  } catch (err) {
    toast(err.message || '详情加载失败。');
  }
}
async function assignCourier() {
  if (saving.value || !selected.value || !couriers.value[courierIndex.value]) return;
  const orderId = selected.value.id;
  saving.value = true;
  try {
    await api(`/admin/orders/${orderId}/assign`, {
      method: 'POST',
      data: { courierId: couriers.value[courierIndex.value].id },
    });
    await selectOrder({ id: orderId });
    await loadOrders();
    toast('运输任务已分配');
  } catch (err) {
    toast(err.message || '分配失败。');
  } finally {
    saving.value = false;
  }
}
async function advanceOrder() {
  if (saving.value || !selected.value) return;
  const transition = nextStatus(selected.value.status);
  if (!transition) return;
  if (!eventLocation.value.trim() || eventDescription.value.trim().length < 2) {
    toast('请填写所在网点，物流说明至少2个字');
    return;
  }
  if (
    selected.value.status === 'delivering' &&
    selected.value.paymentMethod === 'cod' &&
    !fulfillment.value.codCollected
  ) {
    toast('请先确认签收和到付收款');
    return;
  }
  if (
    !(await confirmAction(
      '更新物流状态',
      `确认将 ${selected.value.waybillNo} 更新为“${transition.label}”？更新会同步给用户。`,
    ))
  )
    return;
  saving.value = true;
  const orderId = selected.value.id;
  try {
    await api(`/orders/${orderId}/events`, {
      method: 'POST',
      data: {
        status: transition.status,
        location: eventLocation.value.trim(),
        description: eventDescription.value.trim(),
        ...fulfillment.value,
      },
    });
    await selectOrder({ id: orderId });
    await loadAll();
    toast('物流进度已更新');
  } catch (err) {
    toast(err.message || '更新失败。');
  } finally {
    saving.value = false;
  }
}
async function replyTicket(ticket, status) {
  if (saving.value) return;
  const reply = (replies[ticket.id] || '').trim();
  if (reply.length < 2) {
    toast('处理意见请至少填写2个字');
    return;
  }
  saving.value = true;
  try {
    await api(`/admin/tickets/${ticket.id}`, {
      method: 'PATCH',
      data: { status, reply },
    });
    delete replies[ticket.id];
    await loadTickets();
    toast(status === 'resolved' ? '回复已发送，工单已解决' : '工单已更新为处理中');
  } catch (err) {
    toast(err.message || '工单更新失败。');
  } finally {
    saving.value = false;
  }
}
async function savePricing() {
  if (saving.value || !pricingLoaded.value) return;
  const data = {};
  for (const field of priceFields) {
    const value = String(priceForm[field.key] ?? '').trim();
    if (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value) < 1 || Number(value) > 1000) {
      toast('运价需为 1 至 1000 元，最多两位小数');
      return;
    }
    data[field.key] = Math.round(Number(value) * 100);
  }
  if (!(await confirmAction('保存运价', '确认更新运价？之后提交的新订单将使用新价格。'))) return;
  saving.value = true;
  try {
    await api('/admin/pricing', { method: 'PUT', data });
    toast('运价配置已保存');
  } catch (err) {
    toast(err.message || '运价保存失败。');
  } finally {
    saving.value = false;
  }
}
async function signOut() {
  if (await confirmAction('退出工作台', '确认退出当前管理员账号？')) {
    try {
      await logout();
      selected.value = null;
      orders.value = [];
      dashboard.value = {};
    } catch (err) {
      toast(err.message || '退出失败，请重试');
    }
  }
}
async function createCourier() {
  if (saving.value) return;
  const data = {
    name: courierForm.name.trim(),
    phone: courierForm.phone.trim(),
    username: courierForm.username.trim(),
    password: courierForm.password,
  };
  if (!data.name || !/^1[3-9]\d{9}$/.test(data.phone)) {
    toast('请填写姓名和正确的手机号码');
    return;
  }
  if (!/^[a-zA-Z0-9_-]{3,40}$/.test(data.username)) {
    toast('账号需为3–40位字母、数字、下划线或短横线');
    return;
  }
  if (data.password.length < 12) {
    toast('登录密码至少12位');
    return;
  }
  saving.value = true;
  try {
    await api('/admin/couriers', { method: 'POST', data });
    couriers.value = await api('/admin/couriers');
    Object.assign(courierForm, {
      name: '',
      phone: '',
      username: '',
      password: '',
    });
    toast('运输员工作账号已创建');
  } catch (err) {
    toast(err.message || '账号创建失败');
  } finally {
    saving.value = false;
  }
}
function appendImportedStations(rows) {
  if (saving.value || !stationsLoaded.value) return;
  const known = new Set(stations.value.map((station) => station.id));
  stations.value.push(
    ...rows
      .filter((station) => !known.has(station.id))
      .map((station) => ({
        ...station,
        servicesText: station.servicesText || (station.services || []).join('，'),
        phonesText: (station.phones || []).filter((phone) => phone !== station.phone).join('，'),
        destinationsText: (station.destinations || []).join('，'),
      })),
  );
}
function addStation() {
  if (!stationsLoaded.value || saving.value) return;
  stationQuery.value = '';
  stationDisplayCount.value = 20;
  stations.value.unshift({
    id: `station-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: '',
    contactName: '',
    province: '山东省',
    city: '菏泽市',
    district: '待核对',
    address: '',
    phone: '',
    hours: '请电话确认',
    sourceName: '',
    checkedAt: '',
    directoryOnly: true,
    services: [],
    servicesText: '电话咨询',
  });
}
async function removeStation(stationId) {
  if (saving.value) return;
  const index = stations.value.findIndex((station) => station.id === stationId);
  if (index < 0) return;
  if (await confirmAction('移除网点', '移除后需点击“保存全部网点”才会生效，确认继续？'))
    stations.value.splice(index, 1);
}
async function saveStations() {
  if (saving.value || !stationsLoaded.value) return;
  const data = stations.value.map(({ servicesText, phonesText, destinationsText, ...station }) => ({
    ...station,
    latitude: optionalCoordinate(station.latitude),
    longitude: optionalCoordinate(station.longitude),
    name: station.name.trim(),
    contactName: (station.contactName || '').trim(),
    phone: station.phone.trim(),
    address: station.address.trim(),
    hours: station.hours.trim(),
    sourceName: (station.sourceName || '').trim(),
    checkedAt: (station.checkedAt || '').trim(),
    services: (servicesText || '')
      .split(/[,，、]/)
      .map((text) => text.trim())
      .filter(Boolean),
    phones: [
      ...new Set(
        (phonesText || '')
          .split(/[,，、;；\n]/)
          .map((text) => text.trim())
          .filter(Boolean),
      ),
    ],
    destinations: [
      ...new Set(
        (destinationsText || '')
          .split(/[,，、;；\n]/)
          .map((text) => text.trim())
          .filter(Boolean),
      ),
    ],
  }));
  if (data.some(({ latitude, longitude }) =>
    (latitude !== undefined || longitude !== undefined) && !validMapPoint({ latitude, longitude }))) {
    toast('请成对填写有效的网点纬度和经度');
    return;
  }
  if (
    data.some(
      (station) =>
        !station.name ||
        !station.address ||
        !station.hours ||
        !station.province.trim() ||
        !station.city.trim() ||
        !station.district.trim() ||
        !validContactPhone(station.phone, true) ||
        station.services.length > 10 ||
        station.services.some((service) => service.length > 30),
    )
  ) {
    toast('请填完整网点地址、营业信息；已填写的电话需有效');
    return;
  }
  if (
    !(await confirmAction(
      '保存服务网点',
      `确认发布这 ${data.length} 个网点？用户服务中心会同步更新。`,
    ))
  )
    return;
  saving.value = true;
  try {
    const snapshot = await api('/admin/stations', {
      method: 'PUT',
      data: { revision: stationsRevision.value, items: data },
    });
    stationsRevision.value = snapshot.revision;
    toast('服务网点已保存');
  } catch (err) {
    toast(err.message || '网点保存失败');
  } finally {
    saving.value = false;
  }
}
function emptyStop() {
  return {
    name: '',
    address: '',
    contactName: '',
    phone: '',
    arrivalTime: '',
    stationId: '',
  };
}
function addRoute() {
  if (!routesLoaded.value || saving.value) return;
  routes.value.push({
    id: `route-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: '',
    origin: '',
    destination: '',
    stops: [emptyStop(), emptyStop()],
    departureTime: '08:00',
    schedule: '每天一班',
    bookingMode: 'fixed',
    cutoffTime: '',
    closedDatesText: '',
    mapPathText: '',
    serviceWeekdays: [...allRouteWeekdays],
    driverName: '',
    driverPhone: '',
    vehicleNo: '',
    priceNote: '按重量和目的地计价，以寄件报价为准',
    active: true,
  });
}
async function removeRoute(index) {
  if (saving.value) return;
  if (
    await confirmAction(
      '移除运输线路',
      '移除后需点击“保存全部运输线路”才会生效。已有运单会保留原线路快照，确认继续？',
    )
  )
    routes.value.splice(index, 1);
}
function addStop(route) {
  if (saving.value || route.stops.length >= 40) return;
  route.stops.push(emptyStop());
}
function removeStop(route, index) {
  if (saving.value || route.stops.length <= 2) return;
  route.stops.splice(index, 1);
}
function linkStopToStation(stop, route, index) {
  const station = stationOptions.value[index];
  if (!station?.id) {
    stop.stationId = '';
    return;
  }
  Object.assign(stop, {
    stationId: station.id,
    name: station.name,
    address: [station.province, station.city, station.district, station.address]
      .filter(Boolean)
      .join(' '),
    contactName: station.contactName || route.driverName || '',
    phone: station.phone || '',
  });
}
const optionalCoordinate = (value) => String(value ?? '').trim() === '' ? undefined : Number(value);
const validMapPoint = ({ latitude, longitude }) =>
  Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
  Number.isFinite(longitude) && Math.abs(longitude) <= 180;

async function saveRoutes() {
  if (saving.value || !routesLoaded.value) return;
  const data = routes.value.map(({ closedDatesText, mapPathText, ...route }) => ({
    ...route,
    mapPath: mapPathText?.trim() ? mapPathText.trim().split(/\r?\n/).filter((row) => row.trim()).map((row) => {
      const parts = row.split(/[,，]/);
      if (parts.length !== 2) return {};
      const [latitude, longitude] = parts.map(optionalCoordinate);
      return { latitude, longitude };
    }) : undefined,
    name: route.name.trim(),
    origin: route.origin.trim(),
    destination: route.destination.trim(),
    departureTime: route.departureTime.trim(),
    schedule: route.schedule.trim(),
    cutoffTime: route.cutoffTime?.trim() || undefined,
    closedDates: [...new Set((closedDatesText || '').split(/[\s,，、;；]+/).filter(Boolean))].sort(),
    driverName: route.driverName.trim(),
    driverPhone: route.driverPhone.trim(),
    vehicleNo: route.vehicleNo.trim(),
    priceNote: route.priceNote.trim(),
    stops: route.stops.map((stop) => {
      const normalized = {
        ...stop,
        name: stop.name.trim(),
        address: stop.address.trim(),
        contactName: stop.contactName.trim(),
        phone: stop.phone.trim(),
        arrivalTime: stop.arrivalTime.trim(),
      };
      if (!normalized.stationId) delete normalized.stationId;
      return normalized;
    }),
  }));
  if (data.some(({ mapPath }) => mapPath && (mapPath.length < 2 || mapPath.length > 1000 || !mapPath.every(validMapPoint)))) {
    toast('请为地图线路填写 2 至 1000 个坐标点，每行填写纬度和经度');
    return;
  }
  if (data.some((route) => route.trackingCourierId && !route.vehicleNo)) {
    toast('绑定车辆定位账号前，请填写车牌');
    return;
  }
  const invalidRoute = data.find((route) => {
    const fixed = route.bookingMode === 'fixed';
    const contactsRequired = fixed && !session.config?.demoMode && route.active;
    const linkedIds = route.stops.flatMap((stop) => stop.stationId ? [stop.stationId] : []);
    return (
      !route.name ||
      !route.origin ||
      !route.destination ||
      (fixed && (!route.departureTime || !route.schedule)) ||
      !route.serviceWeekdays.length ||
      !validDriverPhone(route.driverPhone, !contactsRequired) ||
      (contactsRequired && (!route.driverName || !route.vehicleNo)) ||
      route.stops.length < 2 ||
      route.stops.length > 40 ||
      (route.active && linkedIds.length < 2) ||
      new Set(linkedIds).size !== linkedIds.length ||
      route.stops.some(
        (stop) =>
          !stop.name ||
          !stop.address ||
          (fixed && !stop.arrivalTime) ||
          !validContactPhone(stop.phone, !contactsRequired) ||
          (contactsRequired && !stop.contactName),
      )
    );
  });
  if (invalidRoute) {
    toast(
      `请完整填写“${invalidRoute.name || '新线路'}”的线路和经停信息。启用线路需关联至少两个不同网点。`,
    );
    return;
  }
  if (
    !(await confirmAction(
      '发布运输线路',
      `确认保存这 ${data.length} 条运输线路？启用线路将供用户查询和选择。`,
    ))
  )
    return;
  saving.value = true;
  try {
    const snapshot = await api('/admin/routes', {
      method: 'PUT',
      data: { revision: routesRevision.value, items: data },
    });
    routes.value = snapshot.items.map(routeForEditor);
    routesRevision.value = snapshot.revision;
    toast('运输线路已发布');
  } catch (err) {
    toast(err.message || '运输线路保存失败');
  } finally {
    saving.value = false;
  }
}
watch(
  () => session.user?.role,
  (role) => {
    if (role === 'admin') loadAll();
  },
);
onShow(loadAll);
</script>

<style scoped>
.ops-page {
  min-height: 100vh;
  background: #f6f7f9;
  color: #172d47;
}
.ops-container {
  width: 100%;
  max-width: 1240px;
  margin: 0 auto;
  padding: 32px 32px 22px;
  box-sizing: border-box;
}
.workspace-top,
.toolbar,
.ops-tabs,
.panel-heading,
.filter-row,
.action-fields,
.recent-row,
.order-row,
.ticket-head,
.ticket-actions,
.workspace-footer {
  display: flex;
  align-items: center;
}
.workspace-top,
.panel-heading,
.workspace-footer {
  justify-content: space-between;
}
.workspace-top {
  gap: 20px;
  margin-bottom: 28px;
}
.eyebrow {
  display: block;
  color: #f46a23;
  font-size: 11px;
  letter-spacing: 2px;
  font-weight: 700;
}
.workspace-title {
  display: block;
  font-size: 30px;
  font-weight: 750;
  margin-top: 8px;
  letter-spacing: -0.6px;
}
.workspace-subtitle {
  display: block;
  color: #85909e;
  font-size: 13px;
  margin-top: 10px;
  line-height: 1.7;
}
.toolbar {
  gap: 10px;
  flex-wrap: wrap;
}
.demo-tag {
  padding: 6px 10px;
  border: 1px solid #ffdfc9;
  background: #fff4e9;
  border-radius: 7px;
  color: #df712e;
  font-size: 11px;
}
.small-button,
.primary-button,
.text-button,
.tab-button {
  margin: 0;
  border: 0;
  font-size: 13px;
  line-height: 1.5;
  box-sizing: border-box;
  white-space: nowrap;
}
.small-button::after,
.primary-button::after,
.text-button::after,
.tab-button::after {
  border: 0;
}
.small-button {
  padding: 9px 14px;
  background: #fff;
  border: 1px solid #e2e7ed;
  border-radius: 8px;
  color: #617086;
}
.primary-button {
  padding: 12px 19px;
  background: #f46a23;
  color: #fff;
  border-radius: 9px;
  font-weight: 650;
}
.primary-button[disabled],
.small-button[disabled] {
  opacity: 0.5;
}
.text-button {
  padding: 6px 0;
  background: none;
  color: #f46a23;
}
.ops-tabs {
  gap: 32px;
  border-bottom: 1px solid #e4e9ee;
  margin-bottom: 26px;
}
.tab-button {
  padding: 0 0 16px;
  background: none;
  border-radius: 0;
  color: #8692a1;
  position: relative;
  font-weight: 600;
}
.tab-button.active {
  color: #f46a23;
}
.tab-button.active:before {
  position: absolute;
  content: '';
  height: 3px;
  bottom: -1px;
  left: 0;
  right: 0;
  background: #f46a23;
  border-radius: 4px;
}
.count-dot {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  min-width: 17px;
  padding: 1px 4px;
  box-sizing: border-box;
  border-radius: 20px;
  background: #fff0e6;
  color: #e77c42;
  font-size: 10px;
  margin-left: 6px;
}
.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 18px;
  margin-bottom: 24px;
}
.metric-card,
.panel {
  border: 1px solid #e9edf2;
  background: #fff;
  border-radius: 18px;
}
.metric-card {
  padding: 22px;
}
.metric-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: #7d8b9b;
  font-size: 12px;
}
.metric-dot {
  width: 9px;
  height: 9px;
  border-radius: 3px;
  background: #f46a23;
}
.metric-dot.amber {
  background: #e9b14e;
}
.metric-dot.blue {
  background: #6598cd;
}
.metric-dot.green {
  background: #61ad92;
}
.metric-value {
  display: block;
  font-size: 30px;
  line-height: 1.2;
  font-weight: 750;
  letter-spacing: -0.5px;
  margin-top: 18px;
}
.metric-caption {
  display: block;
  color: #a0a8b3;
  font-size: 11px;
  margin-top: 12px;
}
.overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 310px;
  gap: 22px;
}
.panel {
  padding: 25px;
  margin-bottom: 22px;
}
.overview-grid .panel {
  margin-bottom: 0;
}
.panel-heading {
  margin-bottom: 20px;
  gap: 16px;
}
.panel-title {
  display: block;
  font-size: 17px;
  font-weight: 700;
}
.panel-note {
  display: block;
  color: #919ca9;
  font-size: 12px;
  line-height: 1.8;
  margin-top: 7px;
}
.recent-row {
  padding: 17px 0;
  gap: 14px;
  border-bottom: 1px solid #f0f3f6;
  cursor: pointer;
}
.recent-row:last-child {
  border: 0;
  padding-bottom: 0;
}
.parcel-icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: #fff5ed;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.recent-main {
  flex: 1;
  min-width: 0;
}
.order-number {
  font-size: 13px;
  font-weight: 700;
  display: block;
  word-break: break-all;
}
.route-caption,
.date-caption {
  display: block;
  font-size: 11px;
  color: #929eab;
  line-height: 1.6;
  margin-top: 7px;
}
.recent-end {
  text-align: right;
  flex-shrink: 0;
}
.status-chip {
  font-size: 10px;
  padding: 4px 8px;
  line-height: 1.5;
  border-radius: 5px;
  background: #f1f4f8;
  color: #758396;
  display: inline-block;
}
.status-chip.pending_payment {
  background: #fff1e6;
  color: #d28a3a;
}
.status-chip.pending_pickup {
  background: #fff1e6;
  color: #e37436;
}
.status-chip.picked_up,
.status-chip.in_transit,
.status-chip.delivering {
  background: #eaf3ff;
  color: #548bc6;
}
.status-chip.delivered {
  background: #e8f6ef;
  color: #429574;
}
.status-chip.cancelled {
  background: #f2f3f5;
  color: #a1a8b2;
}
.todo-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #fff5ed;
  border: 1px solid #ffeadb;
  border-radius: 12px;
  padding: 18px;
  margin-top: 20px;
  cursor: pointer;
}
.todo-card.blue {
  background: #f0f6fd;
  border-color: #e4edf9;
  margin-top: 12px;
}
.staff-todo {
  width: 100%;
  text-align: left;
}
.todo-count {
  font-size: 27px;
  font-weight: 700;
  display: block;
  color: #e77c42;
}
.blue .todo-count {
  color: #5a8cbd;
}
.todo-label {
  font-size: 12px;
  color: #998471;
  display: block;
  margin-top: 5px;
}
.blue .todo-label {
  color: #8193aa;
}
.todo-arrow {
  font-size: 24px;
  color: #e9b28e;
}
.blue .todo-arrow {
  color: #a1bedb;
}
.workload-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 11px;
  line-height: 1.9;
  color: #a0a8b3;
  margin-top: 22px;
}
.note-dot {
  width: 5px;
  height: 5px;
  background: #b4c4d5;
  border-radius: 50%;
  flex-shrink: 0;
  margin-top: 8px;
}
.filter-row {
  gap: 12px;
  padding-bottom: 20px;
  border-bottom: 1px solid #edf0f4;
  flex-wrap: wrap;
}
.ops-input {
  height: 44px;
  min-height: 44px;
  background: #fafbfd;
  border: 1px solid #e4e9ef;
  border-radius: 9px;
  padding: 0 13px;
  font-size: 12px;
  box-sizing: border-box;
  color: #34485e;
}
.search-input {
  flex: 1;
  min-width: 220px;
}
.select-control {
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 30px;
  box-sizing: border-box;
  padding: 0 14px;
  border: 1px solid #e4e9ef;
  border-radius: 9px;
  font-size: 12px;
  min-width: 145px;
  color: #52667c;
  background: #fff;
}
.select-control text {
  color: #a5aeba;
}
.search-button {
  height: 44px;
}
.order-row {
  gap: 20px;
  padding: 20px 10px;
  border-bottom: 1px solid #edf0f4;
  cursor: pointer;
  border-radius: 8px;
}
.order-row:last-child {
  border-bottom: 0;
}
.order-row.selected {
  background: #fffaf5;
}
.order-col {
  flex: 1;
  min-width: 150px;
}
.route-col {
  flex: 1.2;
  min-width: 180px;
}
.route-primary {
  font-size: 13px;
  font-weight: 650;
}
.route-arrow {
  color: #bbc5d1;
  padding: 0 10px;
}
.assignment-col {
  flex: 0.8;
  text-align: right;
}
.order-amount {
  display: block;
  font-weight: 650;
  font-size: 13px;
  margin-top: 7px;
}
.row-action {
  min-width: 82px;
  text-align: right;
}
.detail-link {
  display: block;
  color: #9aa7b7;
  font-size: 10px;
  margin-top: 9px;
}
.detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
}
.address-box {
  background: #f9fafc;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 18px;
}
.address-label {
  font-size: 10px;
  color: #99a5b2;
  display: block;
  margin-bottom: 10px;
}
.contact-name {
  font-size: 13px;
  font-weight: 650;
  display: block;
}
.contact-name text {
  font-size: 12px;
  color: #7c8c9e;
  font-weight: 400;
  margin-left: 10px;
}
.address-text {
  font-size: 12px;
  color: #8b97a5;
  line-height: 1.8;
  display: block;
  margin-top: 9px;
}
.order-meta {
  display: flex;
  flex-direction: column;
  gap: 9px;
  font-size: 12px;
  color: #8a98a9;
  margin: 20px 0;
}
.action-section {
  border-top: 1px solid #edf0f4;
  padding-top: 22px;
  margin-top: 22px;
}
.action-title {
  font-size: 13px;
  font-weight: 650;
  display: block;
  margin-bottom: 14px;
}
.action-fields {
  gap: 12px;
}
.flex-field {
  flex: 1;
  min-width: 0;
}
.helper-text {
  font-size: 11px;
  color: #95a1af;
  display: block;
  margin-top: 10px;
  line-height: 1.8;
}
.timeline {
  margin-top: 28px;
  padding: 2px 0 0 6px;
}
.timeline-item {
  position: relative;
  display: flex;
  gap: 18px;
  padding: 0 0 26px 0;
  font-size: 12px;
}
.timeline-item:not(:last-child):before {
  content: '';
  position: absolute;
  left: 4px;
  width: 1px;
  top: 9px;
  bottom: 0;
  background: #e6ebf1;
}
.timeline-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #d9e0e8;
  flex-shrink: 0;
  margin-top: 3px;
  position: relative;
  z-index: 1;
}
.timeline-dot.latest {
  background: #f46a23;
  box-shadow: 0 0 0 4px #fff0e6;
}
.event-title {
  font-weight: 650;
  display: block;
  font-size: 12px;
}
.event-description {
  color: #8493a4;
  display: block;
  line-height: 1.8;
  margin-top: 6px;
  font-size: 12px;
}
.ticket-card {
  padding: 22px 0;
  border-top: 1px solid #edf0f4;
}
.ticket-head {
  justify-content: space-between;
}
.ticket-title {
  font-size: 14px;
  font-weight: 650;
}
.ticket-content {
  font-size: 13px;
  line-height: 1.8;
  margin: 14px 0 8px;
  display: block;
  white-space: pre-wrap;
  word-break: break-word;
}
.ticket-reply {
  background: #f3f7fc;
  border-radius: 8px;
  padding: 12px 14px;
  font-size: 12px;
  line-height: 1.8;
  color: #7b8d9f;
  margin-top: 14px;
}
.ops-textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #e4e9ef;
  background: #fafbfd;
  border-radius: 9px;
  padding: 13px;
  min-height: 70px;
  font-size: 12px;
  line-height: 1.8;
  margin-top: 14px;
}
.ticket-actions {
  justify-content: flex-end;
  gap: 10px;
  margin-top: 12px;
}
.pricing-panel {
  max-width: 850px;
}
.pricing-notice {
  padding: 15px 18px;
  background: #fff7ef;
  border: 1px solid #ffead5;
  border-radius: 10px;
  font-size: 12px;
  color: #a88868;
  line-height: 1.9;
  margin: 24px 0;
}
.pricing-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px 30px;
}
.price-field > text {
  display: block;
  color: #6f7f91;
  font-size: 12px;
  margin-bottom: 10px;
}
.price-input-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  border: 1px solid #e4e9ef;
  background: #fafbfd;
  border-radius: 9px;
  padding: 0 13px;
  height: 46px;
  color: #93a0ae;
  font-size: 12px;
}
.price-input {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  color: #172d47;
}
.price-unit {
  flex-shrink: 0;
  font-size: 11px;
}
.save-price {
  display: inline-block;
  margin-top: 28px;
  min-width: 180px;
}
.empty-state {
  padding: 50px 20px;
  text-align: center;
  color: #9aa7b5;
  font-size: 13px;
  line-height: 1.8;
}
.error-banner {
  background: #fff0ed;
  border: 1px solid #ffded7;
  color: #c76855;
  border-radius: 10px;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  gap: 12px;
  margin-bottom: 22px;
}
.workspace-footer {
  font-size: 11px;
  color: #adb5bf;
  margin-top: 28px;
}
.workspace-footer .text-button {
  font-size: 11px;
  color: #8a98aa;
}
.ops-tabs {
  overflow-x: auto;
  white-space: nowrap;
}
.tab-button {
  flex-shrink: 0;
}
.team-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 22px;
  align-items: start;
}
.team-row {
  display: flex;
  align-items: center;
  gap: 14px;
  border-top: 1px solid #edf0f4;
  padding: 20px 0;
}
.team-row:first-of-type {
  margin-top: 22px;
}
.team-avatar {
  width: 44px;
  height: 44px;
  background: #f3f6fa;
  border: 1px solid #e9edf2;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.team-role {
  margin-left: auto;
  font-size: 10px;
  color: #8498ae;
  background: #f0f5fa;
  border-radius: 5px;
  padding: 4px 8px;
}
.team-field {
  margin-top: 20px;
}
.team-field > text {
  display: block;
  font-size: 12px;
  color: #8292a5;
  margin-bottom: 10px;
}
.team-field .ops-input {
  width: 100%;
}
.create-account {
  width: 100%;
  margin-top: 25px;
}
.station-search {
  display: flex;
  gap: 12px;
  align-items: center;
  margin: 22px 0 12px;
}
.station-search .ops-input {
  flex: 1;
  min-width: 0;
}
.station-count {
  margin-bottom: 18px;
}
.show-more-stations {
  display: block;
  margin: 20px auto;
}
.station-editor {
  padding: 24px 0;
  border-top: 1px solid #edf0f4;
}
.station-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 15px;
}
.station-head .action-title {
  margin: 0;
}
.remove-link {
  font-size: 11px;
  color: #b99888;
}
.station-fields {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 20px;
}
.station-wide {
  grid-column: span 3;
}
.save-stations {
  display: inline-block;
  min-width: 180px;
  margin-top: 15px;
}
.cod-check {
  display: flex;
  align-items: center;
  gap: 9px;
  color: #aa805f;
  font-size: 11px;
  line-height: 1.9;
  margin-top: 16px;
  cursor: pointer;
}
.cod-box {
  width: 17px;
  height: 17px;
  border: 1px solid #dfddd8;
  border-radius: 4px;
  flex-shrink: 0;
  color: #fff;
  text-align: center;
  line-height: 15px;
  font-size: 12px;
  box-sizing: border-box;
}
.cod-box.checked {
  background: #f46a23;
  border-color: #f46a23;
}
.route-management-note {
  background: #fff7ed;
  border: 1px solid #ffe8cf;
  border-radius: 10px;
  padding: 14px 17px;
  color: #a8896b;
  font-size: 12px;
  line-height: 1.9;
  margin-top: 10px;
}
.route-editor {
  border-top: 1px solid #e9edf2;
  margin-top: 26px;
  padding-top: 26px;
}
.route-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 20px;
}
.team-field > .route-help {
  margin-top: 6px;
  color: #65768b;
  font-weight: 400;
}
.weekday-choice {
  display: inline-flex;
  align-items: center;
  margin: 4px 12px 4px 0;
}
.route-wide {
  grid-column: span 2;
}
.route-active-control {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #8a9aab;
  font-size: 12px;
  line-height: 1.9;
  margin-top: 22px;
  cursor: pointer;
}
.stops-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 28px;
  gap: 16px;
}
.stops-heading .action-title {
  margin: 0;
}
.stop-editor {
  padding: 20px;
  background: #f8fafc;
  border: 1px solid #e9edf2;
  border-radius: 13px;
  margin-top: 17px;
}
.stop-heading {
  display: flex;
  align-items: center;
  gap: 11px;
  font-size: 12px;
  font-weight: 650;
}
.stop-heading .remove-link {
  margin-left: auto;
  font-weight: 400;
}
.stop-position {
  width: 25px;
  height: 25px;
  line-height: 25px;
  text-align: center;
  border-radius: 8px;
  background: #ffebdc;
  color: #ed925e;
  font-size: 11px;
  flex-shrink: 0;
}
.stop-editor .ops-input {
  background: #fff;
}
.stop-editor .team-field {
  margin-top: 17px;
}
.village-shipment {
  background: #fff8f0;
  border: 1px solid #ffe7ce;
  border-radius: 12px;
  padding: 20px;
  margin-top: 18px;
}
.village-shipment .action-title {
  color: #bd8354;
}
.village-detail {
  margin-top: 17px;
}
.village-label {
  display: block;
  font-size: 10px;
  color: #b99d84;
  margin-bottom: 8px;
}
.village-value {
  display: block;
  font-size: 12px;
  color: #856b55;
  font-weight: 650;
  line-height: 1.8;
}
.village-copy {
  display: block;
  font-size: 11px;
  color: #a28f7e;
  line-height: 1.9;
  margin-top: 6px;
}
.village-note {
  display: block;
  font-size: 10px;
  color: #bfa98f;
  line-height: 1.9;
  border-top: 1px solid #f1e2d0;
  padding-top: 13px;
  margin-top: 17px;
}
@media (max-width: 1000px) {
  .ops-container {
    padding: 26px 22px;
  }
  .overview-grid {
    grid-template-columns: minmax(0, 1fr) 270px;
  }
  .metric-grid {
    gap: 12px;
  }
  .metric-card {
    padding: 18px;
  }
  .metric-value {
    font-size: 25px;
  }
  .assignment-col {
    display: none;
  }
  .order-row {
    gap: 15px;
  }
  .order-col {
    min-width: 135px;
  }
  .route-col {
    min-width: 160px;
  }
  .panel {
    padding: 22px;
  }
}
@media (max-width: 700px) {
  .team-grid {
    grid-template-columns: 1fr;
    gap: 0;
  }
  .station-fields {
    grid-template-columns: 1fr 1fr;
    gap: 0 12px;
  }
  .station-wide {
    grid-column: span 2;
  }
  .station-head .action-title {
    font-size: 12px;
  }
  .save-stations {
    display: block;
    width: 100%;
  }
  .cod-check {
    align-items: flex-start;
  }
  .cod-box {
    margin-top: 3px;
  }
  .route-fields {
    grid-template-columns: 1fr;
    gap: 0;
  }
  .route-wide {
    grid-column: auto;
  }
  .stop-editor {
    padding: 16px;
  }
  .route-management-note {
    padding: 12px;
    font-size: 11px;
  }
  .route-active-control {
    align-items: flex-start;
    font-size: 11px;
  }
  .route-active-control .cod-box {
    margin-top: 3px;
  }
  .village-shipment {
    padding: 16px;
  }
  .village-copy {
    font-size: 11px;
  }
}
@media (max-width: 700px) {
  .ops-container {
    padding: 22px 16px;
  }
  .workspace-top {
    align-items: flex-start;
    flex-direction: column;
    gap: 16px;
  }
  .workspace-title {
    font-size: 26px;
  }
  .workspace-subtitle {
    font-size: 12px;
  }
  .toolbar {
    width: 100%;
  }
  .ops-tabs {
    gap: 24px;
    margin-bottom: 20px;
  }
  .tab-button {
    font-size: 12px;
  }
  .metric-grid {
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .metric-card {
    padding: 17px;
  }
  .metric-value {
    font-size: 24px;
  }
  .metric-caption {
    font-size: 10px;
    line-height: 1.7;
  }
  .overview-grid {
    grid-template-columns: 1fr;
    gap: 18px;
  }
  .panel {
    padding: 18px;
    border-radius: 15px;
  }
  .panel-heading {
    align-items: flex-start;
  }
  .panel-title {
    font-size: 16px;
  }
  .recent-row {
    gap: 10px;
  }
  .recent-main .order-number {
    font-size: 11px;
  }
  .recent-end .date-caption {
    font-size: 9px;
  }
  .parcel-icon {
    width: 36px;
    height: 36px;
  }
  .route-caption {
    font-size: 10px;
  }
  .workload-panel {
    order: -1;
  }
  .filter-row {
    gap: 10px;
  }
  .search-input {
    flex-basis: 100%;
    min-width: 0;
  }
  .filter-row > picker {
    flex: 1;
  }
  .search-button {
    flex: 1;
  }
  .order-row {
    position: relative;
    align-items: flex-start;
    flex-wrap: wrap;
    padding: 18px 0;
    gap: 11px;
  }
  .order-col {
    flex-basis: 58%;
    min-width: 0;
    order: 0;
  }
  .route-col {
    flex-basis: 100%;
    min-width: 0;
    order: 2;
  }
  .route-primary {
    font-size: 12px;
  }
  .row-action {
    flex-basis: 32%;
    order: 1;
    min-width: 0;
    margin-left: auto;
  }
  .row-action .detail-link {
    font-size: 10px;
  }
  .route-col .route-caption {
    margin-top: 4px;
  }
  .detail-grid {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .address-box {
    padding: 15px;
  }
  .action-fields {
    align-items: stretch;
    flex-direction: column;
  }
  .action-fields .flex-field {
    min-height: 44px;
  }
  .action-fields > button {
    min-height: 44px;
  }
  .pricing-grid {
    gap: 20px 14px;
  }
  .price-input-wrap {
    gap: 6px;
    padding: 0 10px;
  }
  .price-unit {
    font-size: 10px;
  }
  .pricing-notice {
    padding: 12px;
    font-size: 11px;
  }
  .save-price {
    display: block;
    width: 100%;
  }
  .ticket-actions .primary-button,
  .ticket-actions .small-button {
    font-size: 12px;
  }
  .workspace-footer {
    margin-top: 22px;
  }
  .error-banner {
    line-height: 1.8;
  }
}
</style>
