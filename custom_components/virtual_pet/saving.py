"""A delayed save with a ceiling, shared by the pet's and the people's stores.

Home Assistant's Store.async_delay_save moves its write back on every call made
before the write is due, so a house sensor that changes every few seconds (each
change saves) would put the write off until shutdown, and a crash would lose
everything since the last start. CappedSave keeps the delayed save on every
call, and once a change has waited R.SAVE_MAX_DELAY it writes at once.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

from homeassistant.core import CoreState, HomeAssistant, callback
from homeassistant.helpers.storage import Store

from . import rates as R


class RequiredStore(Store[dict[str, Any]]):
    """A Store that can also acknowledge an actual disk write."""

    async def async_save_required(self, snapshot: Callable[[], dict[str, Any]]) -> None:
        """Use HA's normal writer lock and report IO failures to the caller."""
        async with self._write_lock:
            if self._read_only:
                raise OSError("The companion save is read-only")
            # HA 2026.11 moved preload cache invalidation into Store's I/O adapter.
            if (io := getattr(self, "_io", None)) is not None:
                io.async_invalidate_cache()
            else:  # HA 2026.10
                self._manager.async_invalidate(self.key)
            # The lock holds ordinary writes back. Keep the queued care and its
            # listeners intact until the snapshot has actually reached disk.
            queued = self._data
            await self._async_write_data(
                {
                    "version": self.version,
                    "minor_version": self.minor_version,
                    "key": self.key,
                    "data": snapshot(),
                }
            )
            # A new save queued during I/O belongs to the next write.
            if self._data is queued:
                self._async_cleanup_delay_listener()
                self._async_cleanup_final_write_listener()
                self._data = None


class CappedSave:
    """store.async_delay_save(data_func, R.SAVE_DELAY), never put off for more
    than R.SAVE_MAX_DELAY. data_func must late-bind (read the owner's current
    data when called): the owner may replace its data object after a load."""

    def __init__(
        self,
        hass: HomeAssistant,
        store: Store[Any],
        data_func: Callable[[], Any],
        *,
        flush: Callable[[Callable[[], Any]], Awaitable[None]] | None = None,
    ) -> None:
        self._hass = hass
        self._store = store
        self._data_func = data_func
        self._flush = flush
        # Loop time of the oldest change not yet written, or None when written.
        self._dirty_since: float | None = None

    def _data(self) -> Any:
        # Called by the Store when it really writes: nothing is waiting any more.
        self._dirty_since = None
        return self._data_func()

    @callback
    def save(self) -> None:
        """Save soon; at once if a change has waited the ceiling already."""
        self._store.async_delay_save(self._data, R.SAVE_DELAY)
        if self._hass.state is CoreState.stopping:
            return  # the Store's final write takes the newest data
        now = self._hass.loop.time()
        if self._dirty_since is None:
            self._dirty_since = now
        elif now - self._dirty_since >= R.SAVE_MAX_DELAY:
            self._dirty_since = None
            write = (
                self._flush(self._data_func)
                if self._flush is not None
                else self._store.async_save(self._data_func())
            )
            self._hass.async_create_task(write, eager_start=True)
