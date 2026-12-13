(() => {
  const { keys, byId, money, text, statusText, escapeHtml, readArray, saveArray,
    api, setMessage, detail, drawMap } = PP;
  const state = { orders: [], selectedId: null, lastStatuses: new Map() };

  async function refresh(selectedId = null) {
    try {
      state.orders = await api('/api/parcels/mine');
      for (const parcel of state.orders) {
        const oldStatus = state.lastStatuses.get(parcel.id);
        if (oldStatus && oldStatus !== parcel.status) {
          setMessage('customerNotice', `${parcel.trackingNumber} changed from ${statusText(oldStatus)} to ${statusText(parcel.status)}.`, 'success');
        }
        state.lastStatuses.set(parcel.id, parcel.status);
      }
      if (selectedId && state.orders.some(parcel => parcel.id === selectedId)) {
        state.selectedId = selectedId;
      } else if (!state.orders.some(parcel => parcel.id === state.selectedId)) {
        state.selectedId = state.orders[0]?.id || null;
      }
      renderOrders();
      setMessage('ordersMessage', `Showing ${state.orders.length} order(s) linked to your account.`);
    } catch (error) {
      setMessage('ordersMessage', `Could not refresh orders: ${error.message}`, 'error');
    }
  }

  function renderOrders() {
    const host = byId('ordersList');
    byId('orderCount').textContent = state.orders.length;
    if (!state.orders.length) {
      host.innerHTML = '<div class="empty-state">Your deliveries will appear here after you book.</div>';
      renderTracking();
      return;
    }
    host.innerHTML = state.orders.map(parcel => `
      <button class="order-card ${parcel.id === state.selectedId ? 'selected' : ''}" data-order-id="${escapeHtml(parcel.id)}" type="button">
        <span><strong>${escapeHtml(parcel.trackingNumber)}</strong><small>${escapeHtml(parcel.destination || 'Delivery address not set')}</small></span>
        <span class="order-arrow">›</span>
      </button>`).join('');
    host.querySelectorAll('[data-order-id]').forEach(button =>
      button.addEventListener('click', () => {
        state.selectedId = button.dataset.orderId;
        renderOrders();
      }));
    renderTracking();
  }

  function renderTracking() {
    const parcel = state.orders.find(item => item.id === state.selectedId);
    const status = byId('trackingStatus');
    byId('payPendingButton').hidden = !parcel || parcel.paymentMethod !== 'STRIPE' || parcel.status !== 'AWAITING_PAYMENT';
    byId('receiptButton').disabled = !parcel;
    byId('supportButton').disabled = !parcel;
    if (!parcel) {
      byId('trackingTitle').textContent = 'Select an order';
      status.textContent = 'WAITING';
      status.className = 'status-chip';
      byId('trackingDetails').textContent = 'Select a delivery to see its route and status.';
      drawMap(byId('customerMap'), [], null, []);
      return;
    }
    byId('trackingTitle').textContent = parcel.trackingNumber || 'Delivery details';
    status.textContent = statusText(parcel.status).toUpperCase();
    status.className = `status-chip status-${String(parcel.status || '').toLowerCase()}`;
    byId('trackingDetails').innerHTML = [
      detail('PICKUP', parcel.pickupAddress),
      detail('DELIVERY', parcel.destination),
      detail('COURIER', parcel.courierId),
      detail('SERVICE', PP.serviceLevelName(parcel.deliverySpeed) || 'Standard'),
      detail('TARGET', parcel.targetDeadline ? new Date(parcel.targetDeadline).toLocaleString()
        : parcel.targetStart === 'PICKUP' ? `${parcel.targetMinutes} minutes after pickup` : 'None'),
      detail('ESTIMATED PRICE', money(parcel.estimatedPrice))
    ].join('');
    drawMap(byId('customerMap'), [parcel], parcel.id, parcel.locationHistory || []);
  }

  function showReceipt() {
    const parcel = state.orders.find(item => item.id === state.selectedId);
    if (!parcel) return;
    if (parcel.paymentMethod === 'STRIPE') {
      window.alert(`BOOKING DETAILS — NOT A RECEIPT\n\nTracking: ${parcel.trackingNumber}\nAmount: ${money(parcel.estimatedPrice)} AUD\nPayment: ${parcel.status === 'AWAITING_PAYMENT' ? 'Awaiting confirmation' : 'Confirmed at booking'}\n\nContact the operator for Stripe receipts or refunds.`);
    } else {
      window.alert(`DEMO RECEIPT — NOT PROOF OF PAYMENT\n\nTracking: ${parcel.trackingNumber}\nFrom: ${parcel.pickupAddress || '—'}\nTo: ${parcel.destination || '—'}\nEstimated total: ${money(parcel.estimatedPrice)}\nPayment: ${statusText(parcel.paymentMethod)}\n\nNo payment was collected.`);
    }
  }

  async function payPending() {
    const parcel = state.orders.find(item => item.id === state.selectedId);
    if (!parcel) return;
    const button = byId('payPendingButton');
    button.disabled = true;
    try {
      const checkout = await api(`/api/payments/${encodeURIComponent(parcel.id)}/checkout`, { method: 'POST' });
      if (checkout.url) window.location.assign(checkout.url);
      else {
        await refresh(parcel.id);
        setMessage('customerNotice', 'Payment confirmed.', 'success');
      }
    } catch (error) {
      setMessage('customerNotice', `Could not resume payment: ${error.message}`, 'error');
    } finally {
      button.disabled = false;
    }
  }

  function createSupportRequest() {
    const parcel = state.orders.find(item => item.id === state.selectedId);
    if (!parcel) return;
    const message = window.prompt('Write a message for the local demo support queue:');
    if (!message || !message.trim()) return;
    const tickets = readArray(keys.tickets);
    tickets.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      trackingNumber: parcel.trackingNumber,
      message: message.trim(),
      createdAt: new Date().toISOString(),
      status: 'OPEN'
    });
    saveArray(keys.tickets, tickets);
    setMessage('customerNotice', 'Support request added to this browser’s local demo queue.', 'success');
  }

  function initialize() {
    const url = new URL(window.location.href);
    const paymentResult = url.searchParams.get('payment');
    if (paymentResult === 'return' || paymentResult === 'cancelled') {
      sessionStorage.removeItem('parcelpilot.checkoutRequest');
      url.searchParams.delete('payment');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      setMessage('customerNotice', paymentResult === 'return'
        ? 'Waiting for Stripe payment confirmation. Refresh if the booking still says awaiting payment.'
        : 'Payment was not completed. Select the pending booking to resume payment.');
    }
    byId('connectionText').textContent = 'Updates every 30 seconds';
    byId('trackingSection').hidden = false;
    byId('refreshOrdersButton').addEventListener('click', () => refresh());
    byId('receiptButton').addEventListener('click', showReceipt);
    byId('payPendingButton').addEventListener('click', payPending);
    byId('supportButton').addEventListener('click', createSupportRequest);
    refresh();
    window.setInterval(refresh, 30000);
  }

  PP.customerTracking = { initialize, refresh };
})();
