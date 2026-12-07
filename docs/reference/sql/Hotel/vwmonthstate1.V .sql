CREATE VIEW dbo.vwmonthstate1
AS
SELECT     cdate, SUM(FB) AS FB, SUM(phone) AS phone, SUM(Rent) AS Rent, SUM(landry) AS landry, 0 AS mini, SUM(sundry) AS sundry, SUM(Extra) AS Extra, 
                      SUM(payment) AS payment, SUM(pl) AS pl, SUM(discount) AS discount
FROM         dbo.vwmonthstate
WHERE     (MONTH(cdate) = 9)
GROUP BY cdate
