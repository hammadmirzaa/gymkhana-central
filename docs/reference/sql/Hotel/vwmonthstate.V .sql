CREATE view vwmonthstate as
SELECT     cdate, SUM(gtotal) AS FB, 0 AS phone, 0 AS Rent, 0 AS landry, 0 AS mini, 0 AS sundry, 0 AS Extra, SUM(Advance) AS payment, 0 AS pl,0 as discount
FROM         dbo.BillMain
WHERE     (Month(CDate) = 9)
GROUP BY cdate
UNION ALL
SELECT     cdate, 0 AS FB, SUM(amount) AS phone, 0 AS Rent, 0 AS landry, 0 AS mini, 0 AS sundry, 0 AS Extra, SUM(rec) AS payment, 0 AS pl,0 as discount
FROM         dbo.telephone
WHERE     (month(CDate) = 9)
GROUP BY cdate
UNION ALL
SELECT     cdate, 0 AS FB, 0 AS phone, 0 AS Rent, 0 AS landry, 0 AS mini, 0 AS sundry, 0 AS Extra, cr - dr AS payment, dr - cr AS pl,0 as discount
FROM         dbo.advance
WHERE     (month(cDate) = 9)
UNION ALL
SELECT     cdate, 0 AS FB, 0 AS phone, SUM(Rent) AS Rent, SUM(Landry) AS Landry, SUM(Mini) AS Mini, SUM(Sundry) AS Sundry, SUM(Extra) AS Extra, 
                      SUM(Advance) AS payment, 0 AS pl,0 as discount
FROM         dbo.RoomClos
WHERE     (month(CDate) = 9)
GROUP BY cdate
UNION ALL
SELECT     cdate, 0 AS FB, 0 AS phone, 0 AS Rent, 0 AS Landry, 0 AS Mini, 0 AS Sundry, 0 AS Extra, SUM(balance) AS payment, 0 AS pl,sum(discount) as discount
FROM         dbo.CheckoutMain
WHERE     (month(CDate) = 9)
GROUP BY cdate
