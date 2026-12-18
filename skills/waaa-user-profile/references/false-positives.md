# False-Positive Suppression Patterns

- `cultural fest` — suppress `urgent` / `deadline` alerts in hostel/club social groups unless from a VIP contact.
- `referral code` / `coupon deadline` — suppress promotional spam matches.
- `sweetmeat` / `meetup promo` — excluded by `\bkeyword\b` word-boundary check (`EC-13`).
