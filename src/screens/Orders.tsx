import React, { useEffect, useMemo, useState } from 'react';
import { Check, ListFilter, MessageCircle, ReceiptText, Star, X } from 'lucide-react';
import { createReview, describeError, hasReview, startConversation, updateOrderStatus } from '../lib/marketplaceService.js';
import {
  availableOrderActions, defaultDueAt, orderGroupOf, orderProgress, validateDeliveryNote, validateDueDate, validateReview, type OrderGroup, STAGE_KEYS
} from '../lib/marketplaceValidation.js';
import { conversationDocId } from '../lib/marketplaceValidation.js';
import { conversationHref, orderHref, serviceHref } from '../lib/routes.js';
import { daysUntil, formatDate, formatDateTime, fromZonedInputValue as fromInputValue, getTimeZone, toMillis, toZonedInputValue as toInputValue } from '../lib/international.js';
import { t } from '../lib/i18n.js';
import { EmptyState, ErrorBox, Field, Price, ScreenHeader, ServiceThumb, Skeletons, Spinner, StatusPill } from '../components/ui.js';
import { useApp } from '../app/AppContext.js';
import { go } from '../app/useRoute.js';
import type { Order, OrderStatus } from '../types.js';

const TABS: OrderGroup[] = ['all', 'ongoing', 'completed', 'cancelled'];

const OrderCard: React.FC<{ order: Order; uid: string }> = ({ order, uid }) => {
  const selling = order.sellerId === uid;
  return (
    <a className="order-card" href={orderHref(order.id)}>
      <ServiceThumb category="all" seed={order.serviceId} />
      <div className="grow stack" style={{ gap: 4 }}>
        <b className="clamp1">{order.serviceTitle}</b>
        <Price amount={order.priceAmount} currency={order.currency} pricingType={order.pricingType} />
        <div className="row wrap" style={{ gap: 8 }}><StatusPill status={order.status} /><span className="faint small">{selling ? `For ${order.buyerName}` : `From ${order.sellerName}`}</span></div>
        <div className="row between"><span className="faint small">{formatDate(order.createdAt)}</span><span className="pill">{t('common.viewDetails')}</span></div>
      </div>
    </a>
  );
};

export const OrdersScreen: React.FC<{ tab: string }> = ({ tab }) => {
  const { user, orders } = useApp();
  const group: OrderGroup = (TABS as string[]).includes(tab) ? (tab as OrderGroup) : 'all';
  const { load } = orders;
  useEffect(() => { void load(true); }, [load]);
  const rows = useMemo(() => orders.items.filter(o => group === 'all' || orderGroupOf(o.status) === group), [orders.items, group]);
  return (
    <div className="page wide">
      <div className="stack">
        <ScreenHeader big title={t('orders.title')} right={<span className="icon-btn" aria-hidden="true"><ListFilter size={20} className="faint" /></span>} />
        <div className="chips" role="tablist">
          {TABS.map(g => <a key={g} role="tab" aria-selected={g === group} className={`chip${g === group ? ' on' : ''}`} href={`#/orders${g === 'all' ? '' : `?tab=${g}`}`}>{t(`orders.${g}`)}</a>)}
        </div>
        <div className="notice">{t('notice.noPayments')}</div>
        {orders.error && <ErrorBox message={orders.error} onRetry={() => load(true)} />}
        {orders.loading && orders.items.length === 0 ? <Skeletons /> : rows.length === 0 && !orders.error ? (
          <EmptyState icon={<ReceiptText />} title={t('orders.empty')} body="Request a service and it will appear here with its progress." action={<a className="btn btn-primary btn-sm" href="#/marketplace">Browse services</a>} />
        ) : <div className="svc-grid">{rows.map(o => <OrderCard key={o.id} order={o} uid={user?.uid ?? ''} />)}</div>}
      </div>
    </div>
  );
};

export const OrderDetailScreen: React.FC<{ id: string }> = ({ id }) => {
  const { user, orders, conversations, toast } = useApp();
  const order = orders.items.find(o => o.id === id);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [dueValue, setDueValue] = useState('');
  const [note, setNote] = useState('');
  const [reviewed, setReviewed] = useState<boolean | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const { load } = orders;

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (order && !dueValue) setDueValue(toInputValue(defaultDueAt(order.deliveryDays))); }, [order, dueValue]);
  useEffect(() => {
    if (order?.status === 'completed' && order.buyerId === user?.uid) hasReview(order.id).then(setReviewed).catch(() => setReviewed(null));
  }, [order?.id, order?.status, order?.buyerId, user?.uid]);

  if (!order) return <div className="page"><ScreenHeader back="#/orders" title="Order" />{orders.loading ? <Spinner /> : orders.error ? <ErrorBox message={orders.error} onRetry={() => load(true)} /> : <EmptyState icon={<ReceiptText />} title="Order not found" body="It may belong to another account." />}</div>;

  const actor = order.sellerId === user?.uid ? 'seller' : 'buyer';
  const actions = availableOrderActions(order.status, actor);
  const progress = orderProgress(order.status);
  const other = actor === 'seller' ? order.buyerName : order.sellerName;
  const dueMs = toMillis(order.dueAt);
  const left = order.dueAt ? daysUntil(order.dueAt) : null;

  const act = async (next: OrderStatus, extra: { deliveryNote?: string; dueAtMs?: number } = {}, ok?: string) => {
    setBusy(next); setError('');
    try { await updateOrderStatus(order.id, next, extra); await load(true); toast(ok ?? `Order marked ${t(`status.${next}`).toLowerCase()}.`); }
    catch (e) { setError(describeError(e)); } finally { setBusy(''); }
  };

  const openChat = async () => {
    try {
      if (actor === 'buyer') { go(conversationHref(await startConversation(order.sellerId, order.serviceId))); return; }
      const existing = conversationDocId(order.sellerId, order.buyerId, order.serviceId);
      if (conversations.items.some(c => c.id === existing)) go(conversationHref(existing));
      else toast('Providers can reply once the buyer has written to them.');
    } catch (e) { toast(describeError(e), 'error'); }
  };

  const dueCheck = actions.includes('accepted') ? validateDueDate(fromInputValue(dueValue)) : null;
  const stamp = (status: OrderStatus) => { const key = STAGE_KEYS[status]; return key ? (order as unknown as Record<string, unknown>)[key] : undefined; };
  const reviewCheck = validateReview(rating, comment);

  return (
    <div className="page wide">
      <ScreenHeader back="#/orders" title="Order details" />
      <div className="detail-grid">
        <div className="stack">
          <div className="card stack">
            <div className="row"><ServiceThumb category="all" seed={order.serviceId} /><div className="grow stack" style={{ gap: 4 }}>
              <a href={serviceHref(order.serviceId)}><b>{order.serviceTitle}</b></a>
              <Price amount={order.priceAmount} currency={order.currency} pricingType={order.pricingType} />
              <div className="row wrap" style={{ gap: 8 }}><StatusPill status={order.status} /><span className="faint small">{actor === 'seller' ? 'You are the provider' : 'You are the buyer'}</span></div>
            </div></div>
            <p className="faint small">With {other} · Requested {formatDateTime(order.createdAt)}</p>
            <div className="notice">{t('notice.noPayments')} The price above is the listing price at the time of the request.</div>
          </div>

          <div className="card stack">
            <h3 className="section-title">Progress</h3>
            <div className="tracker" role="list">
              {progress.steps.map(step => {
                const at = stamp(step.status) ?? (step.status === 'requested' ? order.createdAt : undefined);
                return (
                  <div key={step.status} role="listitem" className={`tracker-step ${step.done ? 'done' : step.current ? 'current' : 'upcoming'}`}>
                    <span className="tracker-dot">{step.done ? <Check /> : null}</span>
                    <div><b>{t(`status.${step.status}`)}</b>{at && (step.done || step.current) ? <small>{formatDateTime(at)}</small> : null}</div>
                  </div>
                );
              })}
              {progress.terminal && (
                <div className="tracker-step done" role="listitem"><span className="tracker-dot" style={{ background: 'var(--danger)', borderColor: 'var(--danger)' }}><X /></span>
                  <div><b>{t(`status.${progress.terminal}`)}</b><small>{formatDateTime(stamp(progress.terminal))}</small></div></div>
              )}
            </div>
            {order.dueAt && order.status !== 'completed' && !progress.terminal && (
              <div className="notice"><b>Deadline:</b> {formatDateTime(dueMs)}{left !== null && <> · {left > 0 ? `${left} day${left === 1 ? '' : 's'} left` : left === 0 ? 'due today' : `${-left} day${left === -1 ? '' : 's'} overdue`}</>}<br /><span className="faint">Shown in your time zone ({getTimeZone()}). Change it in Settings.</span></div>
            )}
          </div>
        </div>

        <div className="stack">
          <div className="card stack"><h3 className="section-title">Request</h3><p className="muted" style={{ whiteSpace: 'pre-wrap' }}>{order.brief}</p>
            {order.deliveryNote && <><div className="divider" /><h4 className="section-title">Delivery note</h4><p className="muted" style={{ whiteSpace: 'pre-wrap' }}>{order.deliveryNote}</p></>}</div>

          {actions.length > 0 && (
            <div className="card stack">
              <h3 className="section-title">Next step</h3>
              {actions.includes('accepted') && (
                <Field label="Agreed deadline" hint={`Shown in your time zone (${getTimeZone()}). Up to 90 days ahead.`}>
                  <input type="datetime-local" className="input" value={dueValue} onChange={e => setDueValue(e.target.value)} />
                </Field>
              )}
              {dueCheck && !dueCheck.isValid && <p className="error">{dueCheck.errors[0]}</p>}
              {actions.includes('delivered') && <Field label="Delivery note" hint="Link to the files or explain what you delivered (required)."><textarea className="textarea" maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></Field>}
              {error && <p className="error" role="alert">{error}</p>}
              <div className="stack" style={{ gap: 10 }}>
                {actions.includes('accepted') && <button className="btn btn-primary" disabled={Boolean(busy) || !dueCheck?.isValid} onClick={() => act('accepted', { dueAtMs: fromInputValue(dueValue) }, 'Order accepted.')}>Accept request</button>}
                {actions.includes('in_progress') && <button className="btn btn-primary" disabled={Boolean(busy)} onClick={() => act('in_progress', {}, 'Work started.')}>Start work</button>}
                {actions.includes('delivered') && <button className="btn btn-primary" disabled={Boolean(busy) || !validateDeliveryNote(note).isValid} onClick={() => act('delivered', { deliveryNote: note }, 'Delivered. The buyer can now confirm.')}>Mark as delivered</button>}
                {actions.includes('completed') && <button className="btn btn-primary" disabled={Boolean(busy)} onClick={() => act('completed', {}, 'Order completed. You can leave a review.')}>Confirm completed work</button>}
                {actions.includes('declined') && <button className="btn btn-danger" disabled={Boolean(busy)} onClick={() => act('declined')}>Decline</button>}
                {actions.includes('cancelled') && <button className="btn btn-danger" disabled={Boolean(busy)} onClick={() => window.confirm('Cancel this order?') && act('cancelled')}>Cancel order</button>}
              </div>
            </div>
          )}

          {order.status === 'completed' && actor === 'buyer' && (
            <div className="card stack">
              <h3 className="section-title">Your review</h3>
              {reviewed === null ? <Spinner /> : reviewed ? <p className="muted small">Thanks, you already reviewed this order.</p> : (
                <>
                  <div className="star-pick" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map(n => <button key={n} role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} className={n <= rating ? 'on' : ''} onClick={() => setRating(n)}><Star /></button>)}</div>
                  <Field label="Comment" hint="5–600 characters. Only completed orders can be reviewed."><textarea className="textarea" maxLength={600} value={comment} onChange={e => setComment(e.target.value)} /></Field>
                  {error && <p className="error" role="alert">{error}</p>}
                  <button className="btn btn-primary" disabled={Boolean(busy) || !reviewCheck.isValid} onClick={async () => {
                    setBusy('review'); setError('');
                    try { await createReview(order, rating, comment); setReviewed(true); toast('Review published.'); }
                    catch (e) { setError(describeError(e)); } finally { setBusy(''); }
                  }}>Publish review</button>
                </>
              )}
            </div>
          )}
          <button className="btn btn-ghost" onClick={openChat}><MessageCircle size={17} />Message {other}</button>
        </div>
      </div>
    </div>
  );
};
