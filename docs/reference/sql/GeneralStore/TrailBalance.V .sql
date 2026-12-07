CREATE view TrailBalance as
SELECT     DailyRpt.Code, SUM(DailyRpt.B) AS dr, 0 AS cr
FROM         DailyRpt
GROUP BY code
HAVING      SUM(b) > 0
UNION ALL
SELECT     DailyRpt.Code, 0 AS dr, SUM(DailyRpt.B) AS cr
FROM         DailyRpt
GROUP BY code
HAVING      SUM(b) < 0


