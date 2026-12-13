(() => {
  const { byId, money, api, setMessage, estimatePrice } = PP;

  // Sizes are ordered so the largest selected item sets the parcel's package size.
  const catalog = [
    { id: 'documents', name: 'Documents', hint: 'Letters, contracts, A4 envelopes', size: 'SMALL', weight: 0.5, dims: [32, 23, 2], icon: '✉️' },
    { id: 'satchel', name: 'Satchel', hint: 'Laptops, bags, briefcases', size: 'SMALL', weight: 3, dims: [50, 30, 20], icon: '💼' },
    { id: 'box', name: 'Small box', hint: 'Clothing, small appliances, gifts', size: 'MEDIUM', weight: 5, dims: [40, 30, 30], icon: '📦' },
    { id: 'fragile', name: 'Fragile', hint: 'Cakes, flowers, pottery', size: 'MEDIUM', weight: 4, dims: [40, 40, 40], icon: '🎂' },
    { id: 'large', name: 'Large box', hint: 'Frames, chairs, flat-pack items', size: 'LARGE', weight: 15, dims: [80, 60, 50], icon: '🗃️' },
    { id: 'oversized', name: 'Oversized', hint: 'Pallets, plants, bulky goods', size: 'LARGE', weight: 30, dims: [120, 80, 80], icon: '🛋️' }
  ];
  const sizeRank = { SMALL: 0, MEDIUM: 1, LARGE: 2 };
  let maxQuantity = 20;
  let operational = { maxItemsPerBooking: 200, maxPackageLines: 10, maxQuantityPerItem: 20,
    maxItemWeightKg: 10000, maxDimensionCm: 10000 };
  let pricing = null;
  const lines = new Map();
  const route = { request: 0, distanceKm: null, straightLineDistanceKm: null, origin: '', destination: '' };
  let user = null;

  const positive = value => Number.isFinite(value) && value > 0;
  const kg = value => `${(Math.round(value * 100) / 100).toLocaleString()} kg`;
  const speed = () => document.querySelector('input[name="speed"]:checked').value;

  function addItem(id, change) {
    const item = catalog.find(entry => entry.id === id);
    const line = lines.get(id) || { id, quantity: 0, weight: item.weight, length: item.dims[0], width: item.dims[1], height: item.dims[2] };
    const total = [...lines.values()].reduce((sum, entry) => sum + entry.quantity, 0);
    if (change > 0 && (total >= operational.maxItemsPerBooking
        || (!lines.has(id) && lines.size >= operational.maxPackageLines))) {
      setMessage('builderMessage', 'The booking has reached the configured item limit.', 'error');
      return;
    }
    line.quantity = Math.min(maxQuantity, operational.maxQuantityPerItem, Math.max(0, line.quantity + change));
    if (line.quantity === 0) lines.delete(id);
    else lines.set(id, line);
    renderTiles();
    renderManifest();
    updateSummary();
  }

  function renderTiles() {
    const host = byId('itemTiles');
    host.replaceChildren(...catalog.map(item => {
      const quantity = lines.get(item.id)?.quantity || 0;
      const tile = document.createElement('div');
      tile.className = `item-tile${quantity ? ' selected' : ''}`;
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'item-pick';
      pick.setAttribute('aria-label', `Add ${item.name}`);
      pick.innerHTML = '<span class="item-icon" aria-hidden="true"></span><strong></strong><small></small>';
      pick.querySelector('.item-icon').textContent = item.icon;
      pick.querySelector('strong').textContent = item.name;
      pick.querySelector('small').textContent = item.hint;
      pick.addEventListener('click', () => addItem(item.id, 1));
      tile.append(pick);
      if (quantity) {
        const badge = document.createElement('span');
        badge.className = 'item-count';
        badge.textContent = `×${quantity}`;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'item-remove';
        remove.setAttribute('aria-label', `Remove one ${item.name}`);
        remove.textContent = '−';
        remove.addEventListener('click', () => addItem(item.id, -1));
        tile.append(badge, remove);
      }
      return tile;
    }));
  }

  function numberField(label, line, key, step) {
    const wrapper = document.createElement('label');
    wrapper.textContent = label;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = step;
    input.step = step;
    input.max = String(key === 'weight' ? operational.maxItemWeightKg : operational.maxDimensionCm);
    input.required = true;
    input.value = line[key];
    input.addEventListener('input', () => {
      line[key] = Number(input.value);
      updateSummary();
    });
    wrapper.append(input);
    return wrapper;
  }

  function renderManifest() {
    byId('manifestStep').hidden = lines.size === 0;
    byId('manifestRows').replaceChildren(...[...lines.values()].map(line => {
      const item = catalog.find(entry => entry.id === line.id);
      const row = document.createElement('div');
      row.className = 'manifest-row';
      const title = document.createElement('strong');
      title.textContent = `${item.icon} ${item.name} × ${line.quantity}`;
      const fields = document.createElement('div');
      fields.className = 'manifest-fields';
      fields.append(
        numberField('Weight each (kg)', line, 'weight', '0.1'),
        numberField('Length (cm)', line, 'length', '0.1'),
        numberField('Width (cm)', line, 'width', '0.1'),
        numberField('Height (cm)', line, 'height', '0.1')
      );
      row.append(title, fields);
      return row;
    }));
  }

  function totals() {
    const all = [...lines.values()];
    const weight = all.reduce((sum, line) => sum + line.quantity * line.weight, 0);
    const valid = all.length > 0 && all.every(line =>
      positive(line.weight) && line.weight <= operational.maxItemWeightKg
      && [line.length, line.width, line.height].every(value => positive(value) && value <= operational.maxDimensionCm));
    return { all, weight, valid };
  }

  function updateSummary() {
    const { all, weight, valid } = totals();
    const distance = route.distanceKm;
    const list = byId('ticketItems');
    list.replaceChildren(...(all.length ? all.map(line => {
      const item = document.createElement('li');
      item.textContent = `${line.quantity} × ${catalog.find(entry => entry.id === line.id).name}`;
      return item;
    }) : [Object.assign(document.createElement('li'), { className: 'ticket-empty', textContent: 'No items yet' })]));
    byId('ticketWeight').textContent = valid ? kg(weight) : '—';
    byId('ticketDistance').textContent = positive(distance)
      ? `${distance} km route · ${Math.round((route.straightLineDistanceKm || 0) * 100) / 100} km straight-line` : '—';
    byId('ticketSpeed').textContent = PP.serviceLevelName(speed());
    byId('ticketPrice').textContent = valid && positive(distance) && pricing
      ? money(estimatePrice(pricing, distance, PP.chargeableWeight(pricing, all), speed(), route.straightLineDistanceKm)) : '$—';
  }

  function buildPayload() {
    const { all, weight, valid } = totals();
    if (!all.length) throw new Error('Choose at least one item to send.');
    if (!valid) throw new Error('Enter a weight and dimensions greater than zero and at most 10,000 for each item.');
    const distance = route.distanceKm;
    if (!positive(distance) || route.origin !== byId('pickupAddress').value.trim()
        || route.destination !== byId('deliveryAddress').value.trim()) {
      throw new Error('Calculate the driving route for the current addresses before booking.');
    }
    const fields = {
      sender: byId('pickupName').value.trim(),
      customerContact: byId('pickupContact').value.trim(),
      pickupAddress: byId('pickupAddress').value.trim(),
      recipient: byId('recipientName').value.trim(),
      destination: byId('deliveryAddress').value.trim()
    };
    if (Object.values(fields).some(value => !value)) throw new Error('Complete the pickup and delivery details.');
    const scheduled = byId('bookingTiming').value === 'SCHEDULED';
    if (scheduled && (!byId('scheduledDate').value || !byId('scheduledWindow').value)) {
      throw new Error('Choose a delivery date and available window.');
    }
    // Items are combined into one parcel: widest footprint, stacked height, largest size class.
    return {
      ...fields,
      packageSize: all.map(line => catalog.find(entry => entry.id === line.id).size)
        .reduce((best, size) => sizeRank[size] > sizeRank[best] ? size : best, 'SMALL'),
      widthCm: Math.max(...all.map(line => line.width)),
      lengthCm: Math.max(...all.map(line => line.length)),
      heightCm: all.reduce((sum, line) => sum + line.quantity * line.height, 0),
      weightKg: weight,
      items: all.map(({ weight, length, width, height, quantity }) => ({ weight, length, width, height, quantity })),
      distanceKm: distance,
      straightLineDistanceKm: route.straightLineDistanceKm,
      deliverySpeed: speed(),
      ...(scheduled ? {
        scheduledDate: byId('scheduledDate').value,
        scheduledWindow: byId('scheduledWindow').value
      } : {}),
      paymentMethod: byId('paymentChoice').value
    };
  }

  async function submit(event) {
    event.preventDefault();
    const button = byId('submitBooking');
    if (button.disabled) return;
    let payload;
    try {
      payload = buildPayload();
    } catch (error) {
      setMessage('builderMessage', error.message, 'error');
      return;
    }
    button.disabled = true;
    setMessage('builderMessage', 'Booking your delivery…');
    try {
      if (payload.paymentMethod === 'STRIPE') {
        const serialized = JSON.stringify(payload);
        const previous = JSON.parse(sessionStorage.getItem('parcelpilot.checkoutRequest') || 'null');
        const requestId = previous?.booking === serialized ? previous.requestId : crypto.randomUUID();
        sessionStorage.setItem('parcelpilot.checkoutRequest', JSON.stringify({ requestId, booking: serialized }));
        const checkout = await api('/api/payments/checkout', {
          method: 'POST', body: JSON.stringify({ requestId, booking: payload })
        });
        if (checkout.url) {
          window.location.assign(checkout.url);
        } else {
          sessionStorage.removeItem('parcelpilot.checkoutRequest');
          await PP.customerTracking.refresh(checkout.parcelId);
          setMessage('builderMessage', 'Payment confirmed. Your booking is ready for dispatch.', 'success');
        }
        return;
      }
      const parcel = await api('/api/parcels', { method: 'POST', body: JSON.stringify(payload) });
      byId('doneTracking').textContent = parcel.trackingNumber;
      byId('doneText').textContent = `${money(parcel.estimatedPrice)} is a demo estimate; no payment was collected.`;
      byId('bookingDone').hidden = false;
      byId('builderForm').hidden = true;
      document.querySelector('.booking-ticket').hidden = true;
      setMessage('builderMessage', '');
      await PP.customerTracking.refresh(parcel.id);
    } catch (error) {
      setMessage('builderMessage', `Could not book delivery: ${error.message}`, 'error');
    } finally {
      button.disabled = false;
    }
  }

  function setRouteSummary(message, kind = '') {
    const element = byId('routeSummary');
    element.textContent = message;
    element.className = `route-summary${kind ? ` ${kind}` : ''}`;
  }

  function invalidateRoute() {
    route.request++;
    route.distanceKm = null;
    route.straightLineDistanceKm = null;
    route.origin = '';
    route.destination = '';
    byId('calculateRouteButton').disabled = false;
    byId('routeMap').hidden = true;
    byId('routeDistance').textContent = 'Not calculated';
    setRouteSummary('');
    updateSummary();
  }

  async function calculateRoute() {
    const origin = byId('pickupAddress').value.trim();
    const destination = byId('deliveryAddress').value.trim();
    invalidateRoute();
    if (!origin || !destination) {
      setRouteSummary('Enter both pickup and delivery addresses.', 'error');
      return;
    }
    const requestId = ++route.request;
    byId('calculateRouteButton').disabled = true;
    setRouteSummary('Calculating route…');
    try {
      const result = await api('/api/booking-route', {
        method: 'POST', body: JSON.stringify({ origin, destination })
      });
      if (requestId !== route.request) return;
      if (!Number.isFinite(result.distanceMeters) || result.distanceMeters < 0
          || !Number.isFinite(result.durationSeconds) || result.durationSeconds < 0
          || !Number.isFinite(result.straightLineDistanceKm) || result.straightLineDistanceKm < 0
          || !Array.isArray(result.points) || result.points.length < 2) {
        throw new Error('The route provider returned an invalid route.');
      }
      const km = Math.max(0.1, Math.round(result.distanceMeters / 100) / 10);
      const minutes = Math.max(1, Math.round(result.durationSeconds / 60));
      const points = result.points;
      const map = byId('routeMap');
      map.hidden = false;
      PP.drawMap(map, [
        { id: 'start', trackingNumber: 'Pickup', currentLocation: points[0] },
        { id: 'end', trackingNumber: 'Delivery', currentLocation: points[points.length - 1] }
      ], 'start', points);
      route.distanceKm = km;
      route.straightLineDistanceKm = result.straightLineDistanceKm;
      route.origin = origin;
      route.destination = destination;
      byId('routeDistance').textContent = `${km} km`;
      updateSummary();
      setRouteSummary(`Driving distance ${km} km · straight-line ${Math.round(result.straightLineDistanceKm * 100) / 100} km · about ${minutes} min`);
    } catch (error) {
      if (requestId !== route.request) return;
      console.warn('Route lookup failed.', error);
      byId('routeMap').hidden = true;
      setRouteSummary(`Could not calculate the route: ${error.message} Check the addresses or try again later.`, 'error');
    } finally {
      if (requestId === route.request) byId('calculateRouteButton').disabled = false;
    }
  }

  function reset() {
    invalidateRoute();
    lines.clear();
    byId('builderForm').reset();
    byId('pickupName').value = user.name;
    byId('pickupContact').value = user.username;
    byId('builderForm').hidden = false;
    document.querySelector('.booking-ticket').hidden = false;
    byId('bookingDone').hidden = true;
    renderTiles();
    renderManifest();
    updateSummary();
  }

  async function initialize() {
    user = await PP.requireRole('CUSTOMER');
    if (!user) return;
    byId('submitBooking').disabled = true;
    byId('accountName').textContent = user.name;
    byId('signOutButton').addEventListener('click', PP.signOut);
    PP.customerTracking.initialize();
    byId('builderForm').addEventListener('submit', submit);
    byId('builderForm').addEventListener('input', updateSummary);
    byId('builderForm').addEventListener('change', updateSummary);
    byId('bookingTiming').addEventListener('change', () => {
      byId('bookingScheduleFields').hidden = byId('bookingTiming').value !== 'SCHEDULED';
    });
    byId('bookAnotherButton').addEventListener('click', reset);
    PP.setupAddressAutocomplete?.('pickupAddress');
    PP.setupAddressAutocomplete?.('deliveryAddress');
    byId('pickupName').value = user.name;
    byId('pickupContact').value = user.username;
    try {
      const payment = await api('/api/payments/config');
      if (payment.enabled === true) {
        const select = byId('paymentChoice');
        const card = document.createElement('option');
        card.value = 'STRIPE';
        card.textContent = payment.live ? 'Card via Stripe' : 'Stripe test card (sandbox)';
        const cash = document.createElement('option');
        cash.value = 'CASH_ON_DELIVERY';
        cash.textContent = 'Cash on delivery';
        select.replaceChildren(card, cash);
        byId('paymentLabel').textContent = payment.live ? 'Payment' : 'Payment — Stripe sandbox';
        byId('paymentNote').textContent = 'The final AUD amount is recalculated on the server and shown by Stripe before you pay. Card bookings wait for payment confirmation.';
        byId('paymentFooter').textContent = payment.live ? 'Card payments handled by Stripe.' : 'Stripe sandbox: no real payments.';
      } else {
        byId('paymentFooter').textContent = 'Payments are simulated.';
      }
      byId('submitBooking').disabled = false;
    } catch (error) {
      setMessage('builderMessage', `Could not load payment options: ${error.message}`, 'error');
    }
    renderTiles();
    updateSummary();
    byId('builderView').hidden = false;
    byId('calculateRouteButton').addEventListener('click', calculateRoute);
    ['pickupAddress', 'deliveryAddress'].forEach(id => {
      byId(id).addEventListener('input', invalidateRoute);
      byId(id).addEventListener('change', invalidateRoute);
    });
    try {
      const addresses = await api('/api/address-book');
      [['savedPickupAddress', 'pickupAddress'], ['savedDeliveryAddress', 'deliveryAddress']].forEach(([selectId, fieldId]) => {
        const select = byId(selectId);
        addresses.forEach(entry => {
          const option = document.createElement('option');
          option.value = entry.address;
          option.textContent = `${entry.label} — ${entry.address}`;
          select.append(option);
        });
        select.addEventListener('change', () => {
          if (!select.value) return;
          const field = byId(fieldId);
          field.value = select.value;
          field.dispatchEvent(new Event('input', { bubbles: true }));
        });
        byId(fieldId).addEventListener('input', () => {
          if (select.value !== byId(fieldId).value) select.value = '';
        });
      });
    } catch (error) {
      setMessage('builderMessage', `Could not load saved addresses: ${error.message}`, 'error');
    }
    try {
      pricing = await api('/api/pricing');
      updateSummary();
    } catch (error) {
      setMessage('builderMessage', `Could not load current pricing: ${error.message}`, 'error');
    }
    try {
      operational = await api('/api/operational-settings');
      maxQuantity = operational.maxQuantityPerItem;
      const zone = operational.timeZone;
      const parts = new Intl.DateTimeFormat('en', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(new Date()).reduce((value, part) => (value[part.type] = part.value, value), {});
      const today = `${parts.year}-${parts.month}-${parts.day}`;
      const latest = new Date(`${today}T12:00:00Z`);
      latest.setUTCDate(latest.getUTCDate() + operational.maxScheduleDaysAhead);
      byId('scheduledDate').min = today;
      byId('scheduledDate').max = latest.toISOString().slice(0, 10);
      byId('scheduledWindow').replaceChildren(...operational.deliveryWindows.map(window => {
        const option = document.createElement('option');
        option.value = window;
        option.textContent = window;
        return option;
      }));
      byId('bookingScheduleNote').textContent =
        `Same-day cutoff ${String(operational.bookingCutoff).slice(0, 5)} · ${zone}`;
      renderManifest();
      updateSummary();
    } catch (error) {
      setMessage('builderMessage', `Could not load booking limits and delivery windows: ${error.message}`, 'error');
    }
    try {
      PP.showServiceTargets(await api('/api/service-levels'));
    } catch (error) {
      setMessage('builderMessage', `Could not load service targets: ${error.message}`, 'error');
    }
  }

  initialize();
})();
