# Browser acceptance (pending)

Run npm start, then open http://127.0.0.1:3000 on desktop and mobile widths (at least 390px).
1. Check clear demo-only warning and twelve module tiles; eleven Coming Soon.
2. Choose customer, sample cities and parcel type; compare three quotes with transparent NGN price components.
3. Book one sample; verify no payment was collected, a tracking reference appears, and retry does not duplicate it.
4. Simulate all tracking events to delivered, confirm terminal state.
5. Switch to administrator; verify aggregate demo counts and sample providers. Switch to rider/outlet/owner and verify Coming Soon concepts.
6. Switch back to customer; prior session bookings must not be visible.
7. Test keyboard navigation, contrast, narrow screens, API errors and no horizontal overflow.

The headless Chromium executable is missing in the current development runner, so these browser checks were not executed. Server endpoint and domain tests pass separately.
