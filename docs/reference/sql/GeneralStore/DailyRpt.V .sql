CREATE view DailyRpt as
SELECT     CODE, SUM(IsNull(Dr, 0) - IsNull(CR, 0)) AS B
FROM         recacc
GROUP BY CODE
UNION
SELECT     CODE, SUM(IsNull(DR, 0) - IsNull(CR, 0)) AS B
FROM         ACCOUNT
GROUP BY CODE

