// notifier.js (E4): Observer pattern for live updates (handbook 4.18).
// Subscribers (WebSocket connections) register for a channel; route handlers
// publish events and every subscriber of that channel is told.
// Channels: "trip:<id>" (passengers / conductor of one trip) and "operator"
// (control-room dashboard). Events (handbook 4.19): trip.location.updated,
// feedback.alert, schedule.changed; plus trip.status.changed,
// trip.seats.updated and disruption.updated.

export class Notifier {
  #channels = new Map(); // channel -> Set of listener functions

  // subscribe: listener(message) is called for every event on `channel`.
  // Returns a function that unsubscribes (call it when the socket closes).
  subscribe(channel, listener) {
    if (!this.#channels.has(channel)) this.#channels.set(channel, new Set());
    this.#channels.get(channel).add(listener);
    return () => {
      const set = this.#channels.get(channel);
      set?.delete(listener);
      if (set?.size === 0) this.#channels.delete(channel);
    };
  }

  // publish: sends { event, trip_id, payload, sent_at } (S4 portfolio:
  // "JSON {trip_id, payload}") to every listener of `channel`.
  // A failing listener is logged and skipped so it cannot block the others.
  publish(channel, event, payload) {
    const message = { event, trip_id: payload?.trip_id ?? null, payload, sent_at: new Date().toISOString() };
    for (const listener of this.#channels.get(channel) ?? []) {
      try {
        listener(message);
      } catch (err) {
        console.error(`Notifier listener on ${channel} failed:`, err.message);
      }
    }
  }

  // publishTrip: an event about one trip goes to that trip's channel and to
  // the operator dashboard.
  publishTrip(trip_id, event, payload) {
    this.publish(`trip:${trip_id}`, event, { trip_id, ...payload });
    this.publish('operator', event, { trip_id, ...payload });
  }

  // subscriberCount: listeners on a channel (for tests).
  subscriberCount(channel) {
    return this.#channels.get(channel)?.size ?? 0;
  }
}
