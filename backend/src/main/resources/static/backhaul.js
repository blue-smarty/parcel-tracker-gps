(() => {
  const { byId, api, requireRole, signOut, escapeHtml, setMessage } = PP;
  let identity;
  let loads = [];
  let emptyLegs = [];

  async function loadShipperData() {
    const [mine, offers] = await Promise.all([api('/api/backhaul/loads/mine'), api('/api/backhaul/offers/mine')]);
    byId('myLoads').innerHTML = `<h3>Your loads</h3>${mine.length ? mine.map(load =>
      `<div class="support-item"><strong>${escapeHtml(load.origin)} → ${escapeHtml(load.destination)}</strong>
        <span>${escapeHtml(load.description)} · ${escapeHtml(load.status)} · pickup ${escapeHtml(new Date(load.pickupAt).toLocaleString())}</span></div>`
    ).join('') : '<p class="field-note">No backhaul loads posted yet.</p>'}`;
    byId('myOffers').innerHTML = `<h3>Offers</h3>${offers.length ? offers.map(offer => {
      const actions = offer.status === 'OFFERED'
        ? `<button class="button button-primary" data-decision="ACCEPT" data-id="${escapeHtml(offer.id)}">Accept</button>
           <button class="button button-quiet" data-decision="DECLINE" data-id="${escapeHtml(offer.id)}">Decline</button>
           <input data-counter-rate="${escapeHtml(offer.id)}" type="number" min="0" step="0.01" placeholder="Counter rate">
           <button class="button button-quiet" data-decision="COUNTER" data-id="${escapeHtml(offer.id)}">Counter</button>` : '';
      return `<div class="support-item"><strong>$${escapeHtml(offer.offeredRate)} · ${escapeHtml(offer.status)}</strong>
        <span>Expires ${escapeHtml(new Date(offer.expiresAt).toLocaleString())}</span>${actions}</div>`;
    }).join('') : '<p class="field-note">No active offers.</p>'}`;
    byId('myOffers').querySelectorAll('[data-decision]').forEach(button => button.addEventListener('click', async () => {
      try {
        await api(`/api/backhaul/offers/${encodeURIComponent(button.dataset.id)}/decision`, {
          method: 'POST', body: JSON.stringify({
            decision: button.dataset.decision,
            counterRate: button.dataset.decision === 'COUNTER'
              ? Number(byId('myOffers').querySelector(`[data-counter-rate="${CSS.escape(button.dataset.id)}"]`).value)
              : null
          })
        });
        setMessage('loadMessage', 'Offer decision recorded.', 'success');
        await loadShipperData();
      } catch (error) {
        setMessage('loadMessage', `Could not update offer: ${error.message}`, 'error');
      }
    }));
  }

  async function loadDispatchData() {
    const [openLoads, legs, floors, activeOffers] = await Promise.all([
      api('/api/backhaul/loads'), api('/api/backhaul/empty-legs'),
      api('/api/backhaul/rate-floors'), api('/api/backhaul/offers')
    ]);
    loads = openLoads;
    emptyLegs = legs;
    byId('offerLoad').innerHTML = loads.map(load =>
      `<option value="${escapeHtml(load.id)}">${escapeHtml(load.origin)} → ${escapeHtml(load.destination)} · ${escapeHtml(load.description)}</option>`
    ).join('');
    byId('offerEmptyLeg').innerHTML = emptyLegs.map(leg =>
      `<option value="${escapeHtml(leg.id)}">${escapeHtml(leg.courierId)} · ${escapeHtml(leg.origin)} → headhaul return</option>`
    ).join('');
    byId('offerForm').querySelector('button[type="submit"]').disabled = !loads.length || !emptyLegs.length;
    byId('matchingLoads').innerHTML = loads.length ? loads.map(load =>
      `<div class="support-item"><strong>${escapeHtml(load.origin)} → ${escapeHtml(load.destination)}</strong>
        <span>${escapeHtml(load.description)} · ${escapeHtml(load.weightKg)} kg · $${escapeHtml(load.requestedRate)}</span>
        <button class="button button-quiet" data-load-checks="${escapeHtml(load.id)}">Check history</button></div>`
    ).join('') : '<p class="field-note">No open backhaul loads.</p>';
    byId('rateFloorList').innerHTML = floors.length ? floors.map(floor =>
      `<div class="support-item"><strong>${escapeHtml(floor.origin)} → ${escapeHtml(floor.destination)}</strong>
        <span>Minimum rate $${escapeHtml(floor.minimumRate)} · updated ${escapeHtml(new Date(floor.updatedAt).toLocaleString())}</span>
        <button class="button button-quiet" data-rate-origin="${escapeHtml(floor.origin)}"
          data-rate-destination="${escapeHtml(floor.destination)}">Rate history</button></div>`
    ).join('') : '<p class="field-note">Configure a lane floor before creating offers.</p>';
    byId('rateFloorList').querySelectorAll('[data-rate-origin]').forEach(button => button.addEventListener('click', async () => {
      try {
        const query = new URLSearchParams({ origin: button.dataset.rateOrigin, destination: button.dataset.rateDestination });
        const history = await api(`/api/backhaul/rate-floors/history?${query}`);
        byId('rateHistoryDetails').innerHTML = history.map(item =>
          `<div class="support-item"><strong>$${escapeHtml(item.newRate)}</strong><span>Previous: $${escapeHtml(item.previousRate)}
          · ${escapeHtml(item.changedBy)} · ${escapeHtml(new Date(item.changedAt).toLocaleString())}</span></div>`
        ).join('') || '<p class="field-note">No rate changes recorded.</p>';
      } catch (error) {
        byId('rateHistoryDetails').textContent = `Could not load rate history: ${error.message}`;
      }
    }));
    byId('matchingLoads').querySelectorAll('[data-load-checks]').forEach(button => button.addEventListener('click', async () => {
      try {
        const history = await api(`/api/backhaul/loads/${encodeURIComponent(button.dataset.loadChecks)}/checks`);
        byId('auditDetails').innerHTML = history.map(check =>
          `<div class="support-item"><strong>${escapeHtml(check.result)} · ${escapeHtml(new Date(check.checkedAt).toLocaleString())}</strong>
          <span>${escapeHtml(check.reasons)} · ${escapeHtml(check.facts)}</span></div>`
        ).join('') || '<p class="field-note">No compliance checks recorded.</p>';
      } catch (error) {
        byId('auditDetails').textContent = `Could not load compliance history: ${error.message}`;
      }
    }));
    byId('activeOffers').innerHTML = activeOffers.length ? activeOffers.map(offer => {
      const actions = offer.status === 'COUNTERED'
        ? `<button class="button button-primary" data-counter-decision="ACCEPT" data-id="${escapeHtml(offer.id)}">Accept counter</button>
           <button class="button button-quiet" data-counter-decision="DECLINE" data-id="${escapeHtml(offer.id)}">Decline counter</button>` : '';
      return `<div class="support-item"><strong>${escapeHtml(offer.status)} · $${escapeHtml(offer.offeredRate)}</strong>
        <span>Offer ${escapeHtml(offer.id)} · expires ${escapeHtml(new Date(offer.expiresAt).toLocaleString())}
        ${offer.counterRate == null ? '' : ` · shipper counter $${escapeHtml(offer.counterRate)}`}</span>${actions}</div>`;
    }).join('') : '<p class="field-note">No active offers.</p>';
    byId('activeOffers').querySelectorAll('[data-counter-decision]').forEach(button => button.addEventListener('click', async () => {
      try {
        await api(`/api/backhaul/offers/${encodeURIComponent(button.dataset.id)}/counter-decision`, {
          method: 'POST', body: JSON.stringify({ decision: button.dataset.counterDecision })
        });
        setMessage('offerMessage', 'Counteroffer decision recorded.', 'success');
        await loadDispatchData();
      } catch (error) {
        setMessage('offerMessage', `Could not respond to counteroffer: ${error.message}`, 'error');
      }
    }));
  }

  async function init() {
    identity = await requireRole(['ADMIN', 'DISPATCHER', 'CUSTOMER', 'COURIER']);
    if (!identity) return;
    byId('accountName').textContent = identity.name || identity.username;
    byId('signOutButton').addEventListener('click', signOut);
    const canPostLoads = ['ADMIN', 'DISPATCHER', 'CUSTOMER'].includes(identity.role);
    byId('shipperPanel').hidden = !canPostLoads;
    byId('driverPanel').hidden = identity.role !== 'COURIER';
    byId('dispatchPanel').hidden = !['ADMIN', 'DISPATCHER'].includes(identity.role);
    byId('loadShipperEmailField').hidden = identity.role === 'CUSTOMER';
    byId('myLoads').hidden = identity.role !== 'CUSTOMER';
    byId('myOffers').hidden = identity.role !== 'CUSTOMER';

    if (canPostLoads) {
      byId('loadForm').addEventListener('submit', async event => {
        event.preventDefault();
        const body = {
          description: byId('loadDescription').value.trim(),
          origin: byId('loadOrigin').value.trim(),
          destination: byId('loadDestination').value.trim(),
          weightKg: Number(byId('loadWeight').value),
          heightCm: Number(byId('loadHeight').value),
          widthCm: Number(byId('loadWidth').value),
          lengthCm: Number(byId('loadLength').value),
          pickupAt: new Date(byId('loadPickup').value).toISOString(),
          deliverBy: new Date(byId('loadDeliverBy').value).toISOString(),
          requestedRate: Number(byId('loadRate').value),
          massAccurate: byId('attestMass').checked,
          scheduleSafe: byId('attestSchedule').checked,
          primaryDutyAcknowledged: byId('attestPrimaryDuty').checked,
          ...(identity.role === 'CUSTOMER' ? {} : { shipperEmail: byId('loadShipperEmail').value.trim() })
        };
        try {
          const created = await api('/api/backhaul/loads', { method: 'POST', body: JSON.stringify(body) });
          setMessage('loadMessage', created.status === 'OPEN'
            ? 'Load posted. Dispatch can now review offers.' : 'Load saved on hold because required CoR declarations were not confirmed.',
          created.status === 'OPEN' ? 'success' : 'error');
          if (identity.role === 'CUSTOMER') await loadShipperData();
          else await loadDispatchData();
        } catch (error) {
          setMessage('loadMessage', `Could not post load: ${error.message}`, 'error');
        }
      });
      if (identity.role === 'CUSTOMER') await loadShipperData();
    }

    if (identity.role === 'COURIER') {
      byId('fatigueForm').addEventListener('submit', async event => {
        event.preventDefault();
        try {
          await api('/api/backhaul/fatigue', { method: 'POST', body: JSON.stringify({
            hoursOption: byId('fatigueHoursOption').value,
            availableWorkHours24h: Number(byId('available24h').value),
            availableWorkHours7d: Number(byId('available7d').value),
            hoursUntilRest: Number(byId('hoursUntilRest').value),
            fitToDrive: byId('fitToDrive').checked,
            workDiaryReference: byId('workDiaryReference').value.trim()
          }) });
          setMessage('fatigueMessage', 'Availability recorded. Dispatch can use it for matching for up to one hour.', 'success');
        } catch (error) {
          setMessage('fatigueMessage', `Could not record availability: ${error.message}`, 'error');
        }
      });
    }

    if (['ADMIN', 'DISPATCHER'].includes(identity.role)) {
      byId('refreshMatching').addEventListener('click', loadDispatchData);
      byId('truckForm').addEventListener('submit', async event => {
        event.preventDefault();
        const n = id => Number(byId(id).value);
        const courierId = byId('truckCourierId').value.trim();
        try {
          await api(`/api/backhaul/trucks/${encodeURIComponent(courierId)}`, {
            method: 'PUT', body: JSON.stringify({
              equipment: byId('truckEquipment').value.trim(), homeBase: byId('truckHomeBase').value.trim(),
              tareKg: n('truckTare'), combinationTareKg: n('truckCombinationTare'),
              gvmKg: n('truckGvm'), gcmKg: n('truckGcm'),
              payloadKg: n('truckPayload'), maxHeightCm: n('truckHeight'), maxWidthCm: n('truckWidth'),
              maxLengthCm: n('truckLength'), active: byId('truckActive').checked
            })
          });
          setMessage('truckMessage', 'Truck profile saved.', 'success');
          await loadDispatchData();
        } catch (error) {
          setMessage('truckMessage', `Could not save truck: ${error.message}`, 'error');
        }
      });
      byId('rateForm').addEventListener('submit', async event => {
        event.preventDefault();
        try {
          await api('/api/backhaul/rate-floors', { method: 'PUT', body: JSON.stringify({
            origin: byId('rateOrigin').value.trim(), destination: byId('rateDestination').value.trim(),
            minimumRate: Number(byId('minimumRate').value)
          }) });
          setMessage('rateMessage', 'Lane rate floor saved and recorded in rate history.', 'success');
          await loadDispatchData();
        } catch (error) {
          setMessage('rateMessage', `Could not save rate floor: ${error.message}`, 'error');
        }
      });
      byId('offerForm').addEventListener('submit', async event => {
        event.preventDefault();
        try {
          const result = await api('/api/backhaul/offers', { method: 'POST', body: JSON.stringify({
            loadId: byId('offerLoad').value,
            emptyLegId: byId('offerEmptyLeg').value,
            offeredRate: Number(byId('offerRate').value),
            plannedWorkHours: Number(byId('plannedWorkHours').value),
            expectedElapsedHours: Number(byId('expectedElapsedHours').value),
            routeAccessReference: byId('routeAccessReference').value.trim(),
            expiresAt: new Date(byId('offerExpiry').value).toISOString()
          }) });
          setMessage('offerMessage', result.result === 'CHECKS_PASSED'
            ? `Checks passed and offer ${result.offer.id} was created. ${result.reasons.join(' ')}`
            : `Offer blocked: ${result.reasons.join(' ')}`, result.result === 'CHECKS_PASSED' ? 'success' : 'error');
          await loadDispatchData();
        } catch (error) {
          setMessage('offerMessage', `Could not check or create offer: ${error.message}`, 'error');
        }
      });
      await loadDispatchData();
    }
  }

  init().catch(error => {
    console.error('Backhaul page failed to initialize.', error);
  });
})();
