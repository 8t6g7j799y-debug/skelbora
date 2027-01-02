# Duomenų bazė

PostgreSQL. Sugeneruota komanda `npm run docs` pritaikius visas migracijas iš `migrations/`.

Jau pritaikytų migracijų nekeiskite: pakeitimui kurkite naują failą su kitu numeriu.

## app_settings

Serverio susikurtos reikšmės, pvz. pranešimų raktai.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| key | text | ne |  |
| value | text | ne |  |

## appeals

Apeliacijos dėl skelbimų ir paskyrų.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| user_id | uuid | ne | users |
| listing_id | uuid | taip | listings |
| body | text | ne |  |
| status | text | ne |  |
| resolution | text | ne |  |
| created_at | timestamp with time zone | ne |  |

## audit_log

Administratorių veiksmai, įrašų keisti negalima.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | bigint | ne |  |
| admin_id | uuid | ne | users |
| action | text | ne |  |
| target | text | ne |  |
| reason | text | ne |  |
| created_at | timestamp with time zone | ne |  |

## blocks

Kas ką užblokavo.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| user_id | uuid | ne | users |
| blocked_id | uuid | ne | users |
| created_at | timestamp with time zone | ne |  |

## cart_items

Krepšelis.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| user_id | uuid | ne | users |
| listing_id | uuid | ne | listings |
| quantity | integer | ne |  |
| created_at | timestamp with time zone | ne |  |

## conversations

Pokalbiai: vienas pirkėjas ir vienas skelbimas.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| listing_id | uuid | ne | listings |
| buyer_id | uuid | ne | users |
| seller_id | uuid | ne | users |
| buyer_read_at | timestamp with time zone | ne |  |
| seller_read_at | timestamp with time zone | ne |  |
| last_at | timestamp with time zone | ne |  |
| reminded_at | timestamp with time zone | taip |  |
| buyer_archived_at | timestamp with time zone | taip |  |
| seller_archived_at | timestamp with time zone | taip |  |

## courier_claims

Pretenzijos kurjeriui dėl platformos nuostolių.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| order_id | uuid | ne | orders |
| loss_cents | integer | ne |  |
| status | text | ne |  |
| got_cents | integer | ne |  |
| note | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| sent_at | timestamp with time zone | taip |  |
| done_at | timestamp with time zone | taip |  |

## draft_images

Juodraščių nuotraukos; paskelbus perkeliamos į `listing_images`.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| draft_id | uuid | ne | drafts |
| file | text | ne |  |
| thumb | text | taip |  |
| phash | bit | taip |  |
| position | integer | ne |  |
| created_at | timestamp with time zone | ne |  |

## drafts

Nebaigti skelbimai, po 90 dienų be pakeitimų ištrinami.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| user_id | uuid | ne | users |
| form | jsonb | ne |  |
| created_at | timestamp with time zone | ne |  |
| updated_at | timestamp with time zone | ne |  |

## email_outbox

Laiškų eilė.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | bigint | ne |  |
| user_id | uuid | taip | users |
| to_email | text | ne |  |
| subject | text | ne |  |
| body | text | ne |  |
| attempts | integer | ne |  |
| next_at | timestamp with time zone | ne |  |
| sent_at | timestamp with time zone | taip |  |
| last_error | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| reply_to | text | ne |  |

## email_tokens

Vienkartinės nuorodos (saugoma tik santrauka).

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| token_hash | text | ne |  |
| user_id | uuid | ne | users |
| kind | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| expires_at | timestamp with time zone | ne |  |
| new_email | text | taip |  |

## favorites

Įsiminti skelbimai.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| user_id | uuid | ne | users |
| listing_id | uuid | ne | listings |
| created_at | timestamp with time zone | ne |  |

## feedback

Bandytojų pastabos.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | bigint | ne |  |
| user_id | uuid | taip | users |
| task | text | ne |  |
| body | text | ne |  |
| page | text | ne |  |
| device | text | ne |  |
| done | boolean | ne |  |
| created_at | timestamp with time zone | ne |  |

## follows

Sekamos parduotuvės.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| user_id | uuid | ne | users |
| shop_id | uuid | ne | users |
| checked_at | timestamp with time zone | ne |  |

## invoice_counters

Paskutinis sąskaitos numeris pagal seriją.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| series | text | ne |  |
| last | integer | ne |  |

## invoices

Išrašytos sąskaitos faktūros, nekeičiamos.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| series | text | ne |  |
| number | integer | ne |  |
| kind | text | ne |  |
| order_id | uuid | ne | orders |
| credits | uuid | taip | invoices |
| issued_at | timestamp with time zone | ne |  |
| seller | jsonb | ne |  |
| buyer_name | text | ne |  |
| lines | jsonb | ne |  |
| vat_rate | numeric | ne |  |
| net_cents | integer | ne |  |
| vat_cents | integer | ne |  |
| total_cents | integer | ne |  |

## listing_images

Skelbimų nuotraukos.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| listing_id | uuid | ne | listings |
| file | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| position | integer | ne |  |
| thumb | text | taip |  |
| phash | bit | taip |  |
| seen | boolean | ne |  |

## listing_prices

Kainų istorija, pildo trigeris.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | bigint | ne |  |
| listing_id | uuid | ne | listings |
| price_cents | integer | ne |  |
| created_at | timestamp with time zone | ne |  |

## listing_views

Peržiūros pagal dieną.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| listing_id | uuid | ne | listings |
| day | date | ne |  |
| views | integer | ne |  |

## listings

Skelbimai.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| seller_id | uuid | ne | users |
| title | text | ne |  |
| description | text | ne |  |
| price_cents | integer | ne |  |
| category | text | ne |  |
| condition | text | ne |  |
| city | text | ne |  |
| delivery | ARRAY | ne |  |
| status | text | ne |  |
| views | integer | ne |  |
| search | text | taip |  |
| created_at | timestamp with time zone | ne |  |
| updated_at | timestamp with time zone | ne |  |
| attrs | jsonb | ne |  |
| expires_at | timestamp with time zone | ne |  |
| price_notified_at | timestamp with time zone | taip |  |
| removal_reason | text | taip |  |
| sub | text | taip |  |
| stock | integer | ne |  |
| multi | boolean | ne |  |
| allow_offers | boolean | ne |  |
| away | boolean | ne |  |
| review_flags | jsonb | ne |  |
| review_ok | ARRAY | ne |  |
| queued_at | timestamp with time zone | taip |  |
| parcel | text | taip |  |
| place | text | taip |  |
| promo_at | timestamp with time zone | taip |  |

## messages

Žinutės.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| conversation_id | uuid | ne | conversations |
| sender_id | uuid | ne | users |
| body | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| image | text | taip |  |
| kind | text | ne |  |

## notifications

Pranešimai svetainėje.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | bigint | ne |  |
| user_id | uuid | ne | users |
| body | text | ne |  |
| link | text | ne |  |
| read | boolean | ne |  |
| created_at | timestamp with time zone | ne |  |

## offers

Derybos dėl kainos.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| listing_id | uuid | ne | listings |
| buyer_id | uuid | ne | users |
| seller_id | uuid | ne | users |
| amount_cents | integer | ne |  |
| status | text | ne |  |
| expires_at | timestamp with time zone | ne |  |
| created_at | timestamp with time zone | ne |  |
| updated_at | timestamp with time zone | ne |  |
| promo | boolean | ne |  |

## order_events

Užsakymo eiga.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | bigint | ne |  |
| order_id | uuid | ne | orders |
| actor_id | uuid | taip | users |
| status | text | ne |  |
| detail | text | ne |  |
| created_at | timestamp with time zone | ne |  |

## order_items

Užsakymo prekės.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| order_id | uuid | ne | orders |
| listing_id | uuid | ne | listings |
| title | text | ne |  |
| quantity | integer | ne |  |
| unit_cents | integer | ne |  |

## orders

Užsakymai ir jų terminai.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| listing_id | uuid | ne | listings |
| buyer_id | uuid | ne | users |
| seller_id | uuid | ne | users |
| title | text | ne |  |
| price_cents | integer | ne |  |
| status | text | ne |  |
| delivery | text | ne |  |
| address | text | ne |  |
| note | text | ne |  |
| shipping_carrier | text | taip |  |
| tracking_code | text | taip |  |
| dispute_reason | text | taip |  |
| created_at | timestamp with time zone | ne |  |
| updated_at | timestamp with time zone | ne |  |
| shipping_cents | integer | ne |  |
| pay_required | boolean | ne |  |
| locker_id | text | taip |  |
| quantity | integer | ne |  |
| seller_type | text | ne |  |
| protection_cents | integer | ne |  |
| pay_by | timestamp with time zone | taip |  |
| ship_by | timestamp with time zone | taip |  |
| complete_by | timestamp with time zone | taip |  |
| ship_reminded | boolean | ne |  |
| extend_days | integer | taip |  |
| extend_state | text | taip |  |
| return_state | text | taip |  |
| return_tracking | text | ne |  |
| partial_cents | integer | taip |  |
| partial_state | text | taip |  |
| parcel | text | taip |  |
| phone | text | ne |  |
| claim | text | taip |  |
| late_told | boolean | ne |  |
| return_locker | text | taip |  |
| return_by | timestamp with time zone | taip |  |

## payments

Mokėjimai, pervedimai ir grąžinimai.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| order_id | uuid | ne | orders |
| provider | text | ne |  |
| provider_ref | text | taip |  |
| checkout_url | text | taip |  |
| amount_cents | integer | ne |  |
| fee_cents | integer | ne |  |
| payout_cents | integer | ne |  |
| currency | text | ne |  |
| status | text | ne |  |
| attempts | integer | ne |  |
| next_at | timestamp with time zone | ne |  |
| last_error | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| updated_at | timestamp with time zone | ne |  |
| refund_cents | integer | ne |  |
| provider_charge | text | taip |  |
| chargeback | text | taip |  |
| part_refunded | boolean | ne |  |
| checked_at | timestamp with time zone | taip |  |
| mismatch | text | ne |  |
| return_cents | integer | ne |  |
| withheld_cents | integer | taip |  |
| wallet_at | timestamp with time zone | taip |  |

## payout_accounts

Pardavėjų sąskaitos pas mokėjimų partnerį.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| user_id | uuid | ne | users |
| provider | text | ne |  |
| ref | text | ne |  |
| ready | boolean | ne |  |
| checked_at | timestamp with time zone | ne |  |
| created_at | timestamp with time zone | ne |  |
| held | boolean | ne |  |

## payouts

Pardavėjų išmokos iš balanso į banką.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| user_id | uuid | ne | users |
| provider | text | ne |  |
| cents | integer | ne |  |
| auto | boolean | ne |  |
| status | text | ne |  |
| provider_ref | text | taip |  |
| attempts | integer | ne |  |
| next_at | timestamp with time zone | ne |  |
| checked_at | timestamp with time zone | taip |  |
| last_error | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| done_at | timestamp with time zone | taip |  |

## push_outbox

Laukiantys išsiųsti pranešimai telefonams.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | bigint | ne |  |
| user_id | uuid | ne | users |
| body | text | ne |  |
| link | text | ne |  |
| created_at | timestamp with time zone | ne |  |

## push_subs

Įrenginiai, kurie gauna pranešimus. Dingsta kartu su prisijungimu.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| session_hash | text | ne | sessions |
| user_id | uuid | ne | users |
| endpoint | text | ne |  |
| p256dh | text | ne |  |
| auth | text | ne |  |
| created_at | timestamp with time zone | ne |  |

## rate_hits

Jautrių veiksmų ribojimas, bendras visiems procesams.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| key | text | ne |  |
| n | integer | ne |  |
| until | timestamp with time zone | ne |  |

## recovery_codes

Atsarginiai prisijungimo kodai.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| user_id | uuid | ne | users |
| code_hash | text | ne |  |

## reports

Pranešimai apie pažeidimus.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| reporter_id | uuid | ne | users |
| listing_id | uuid | taip | listings |
| user_id | uuid | taip | users |
| reason | text | ne |  |
| detail | text | ne |  |
| status | text | ne |  |
| resolution | text | ne |  |
| created_at | timestamp with time zone | ne |  |

## return_shipments

Grąžinimo siuntos.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| order_id | uuid | ne | orders |
| provider | text | ne |  |
| provider_ref | text | ne |  |
| carrier | text | ne |  |
| tracking | text | ne |  |
| cost_cents | integer | ne |  |
| status | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| updated_at | timestamp with time zone | ne |  |
| checked_at | timestamp with time zone | taip |  |

## reviews

Atsiliepimai.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| order_id | uuid | ne | orders |
| subject_id | uuid | ne | users |
| author_id | uuid | ne | users |
| rating | smallint | ne |  |
| body | text | ne |  |
| reply | text | ne |  |
| status | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| about | text | ne |  |
| images | ARRAY | ne |  |

## saved_searches

Išsaugotos paieškos.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| user_id | uuid | ne | users |
| query | text | ne |  |
| label | text | ne |  |
| checked_at | timestamp with time zone | ne |  |
| created_at | timestamp with time zone | ne |  |

## schema_migrations

Pritaikytos migracijos.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| name | text | ne |  |
| sha256 | text | ne |  |
| applied_at | timestamp with time zone | ne |  |

## search_misses

Paieškų be rezultatų žodžiai, be ryšio su žmogumi.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| day | date | ne |  |
| term | text | ne |  |
| n | integer | ne |  |

## seller_adjustments

Kompensacijos ir skolos pardavėjams.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| seller_id | uuid | ne | users |
| order_id | uuid | ne | orders |
| kind | text | ne |  |
| cents | integer | ne |  |
| left_cents | integer | ne |  |
| status | text | ne |  |
| reason | text | ne |  |
| attempts | integer | ne |  |
| next_at | timestamp with time zone | ne |  |
| last_error | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| done_at | timestamp with time zone | taip |  |
| wallet_at | timestamp with time zone | taip |  |

## sessions

Prisijungimo sesijos.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| token_hash | text | ne |  |
| user_id | uuid | ne | users |
| created_at | timestamp with time zone | ne |  |
| expires_at | timestamp with time zone | ne |  |

## shipments

Siuntos.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| order_id | uuid | ne | orders |
| provider | text | ne |  |
| provider_ref | text | ne |  |
| carrier | text | ne |  |
| tracking | text | ne |  |
| status | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| updated_at | timestamp with time zone | ne |  |
| checked_at | timestamp with time zone | taip |  |

## shops

Parduotuvės.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| user_id | uuid | ne | users |
| slug | text | ne |  |
| name | text | ne |  |
| about | text | ne |  |
| field | text | ne |  |
| website | text | ne |  |
| logo | text | taip |  |
| created_at | timestamp with time zone | ne |  |

## support_tickets

Pagalbos užklausos ir atsakymai.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| user_id | uuid | taip | users |
| email | text | ne |  |
| topic | text | ne |  |
| body | text | ne |  |
| reply | text | ne |  |
| status | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| done_at | timestamp with time zone | taip |  |

## tax_notices

Prašymai pateikti mokesčių duomenis ir priminimai.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| user_id | uuid | ne | users |
| year | integer | ne |  |
| asked_at | timestamp with time zone | ne |  |
| first_at | timestamp with time zone | taip |  |
| second_at | timestamp with time zone | taip |  |
| blocked_at | timestamp with time zone | taip |  |
| told_at | timestamp with time zone | taip |  |

## tax_profiles

Pardavėjų duomenys mokesčių ataskaitai (užšifruoti).

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| user_id | uuid | ne | users |
| data | text | ne |  |
| updated_at | timestamp with time zone | ne |  |

## tax_reports

Mokesčių inspekcijai teikti failai (turinys užšifruotas).

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| year | integer | ne |  |
| kind | text | ne |  |
| ref | text | ne |  |
| status | text | ne |  |
| sellers | integer | ne |  |
| docs | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| decided_at | timestamp with time zone | taip |  |

## terms_accepted

Kas, kada ir kurią taisyklių versiją priėmė.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| user_id | uuid | ne | users |
| version | text | ne |  |
| accepted_at | timestamp with time zone | ne |  |

## users

Naudotojai.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| id | uuid | ne |  |
| email | text | ne |  |
| password_hash | text | ne |  |
| name | text | ne |  |
| city | text | ne |  |
| phone | text | ne |  |
| seller_type | text | ne |  |
| company_name | text | ne |  |
| company_code | text | ne |  |
| role | text | ne |  |
| status | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| email_verified_at | timestamp with time zone | taip |  |
| email_notify | boolean | ne |  |
| totp_secret | text | taip |  |
| totp_enabled | boolean | ne |  |
| totp_last_step | bigint | ne |  |
| business_address | text | ne |  |
| away_since | timestamp with time zone | taip |  |
| adult_at | timestamp with time zone | taip |  |
| bundle_two | integer | ne |  |
| bundle_more | integer | ne |  |
| terms_version | text | taip |  |
| email_bad_at | timestamp with time zone | taip |  |
| avatar | text | taip |  |
| about | text | ne |  |
| seen_at | timestamp with time zone | taip |  |
| sizes | jsonb | ne |  |

## webhook_events

Jau apdoroti partnerių pranešimai.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| provider | text | ne |  |
| event_id | text | ne |  |
| received_at | timestamp with time zone | ne |  |

## withdrawals

Sutarties atsisakymai.

| Stulpelis | Tipas | Gali būti tuščias | Rodo į |
|---|---|---|---|
| order_id | uuid | ne | orders |
| full_name | text | ne |  |
| email | text | ne |  |
| statement | text | ne |  |
| status | text | ne |  |
| created_at | timestamp with time zone | ne |  |
| settled_at | timestamp with time zone | taip |  |
