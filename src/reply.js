/**
 * Kaip greitai pardavėjas paprastai atsako: 'hour', 'hours', 'day', 'days' arba NULL.
 * Imama pusiausvyros vieta (mediana) iš paskutinių pokalbių per 90 dienų, todėl viena lėta diena įvertinimo nesugadina.
 * Mažiau nei 3 pokalbiai dar nieko nerodo. Per 3 dienas neatsakytas klausimas laikomas neatsakytu.
 * @param {string} id SQL išraiška su pardavėjo ID
 */
export const replySpeed =
  id => `(SELECT CASE WHEN n < 3 THEN NULL WHEN med <= 3600 THEN 'hour' WHEN med <= 21600 THEN 'hours' WHEN med <= 86400 THEN 'day' WHEN med <= 259200 THEN 'days' END FROM (
  SELECT count(*) AS n, percentile_disc(0.5) WITHIN GROUP (ORDER BY coalesce(extract(epoch FROM s.at - b.at), 1e9)) AS med
  FROM (SELECT id, buyer_id, seller_id FROM conversations WHERE seller_id=${id} AND last_at > now() - interval '90 days' ORDER BY last_at DESC LIMIT 50) k
  CROSS JOIN LATERAL (SELECT min(created_at) AS at FROM messages WHERE conversation_id=k.id AND sender_id=k.buyer_id) b
  CROSS JOIN LATERAL (SELECT min(created_at) AS at FROM messages WHERE conversation_id=k.id AND sender_id=k.seller_id AND created_at > b.at) s
  WHERE b.at IS NOT NULL AND (s.at IS NOT NULL OR b.at < now() - interval '3 days')) x)`;
