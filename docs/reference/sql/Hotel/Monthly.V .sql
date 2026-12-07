CREATE view Monthly as 
(
SELECT     CDate, LEFT(TableNo, 4) AS TABLENO, SUM(Total) AS TABL, 0 AS ROOM, 0 AS PARCEL, 0 AS BANQUET, 0 AS COMP, SUM(Service) AS SERVICE, 
                      SUM(Discount) AS DISCOUNT
FROM         BillMain
WHERE     (MONTH(CDate) = 3) AND LEFT(TableNo, 4) = 'TABL'
GROUP BY CDate, LEFT(TableNo, 4)
UNION ALL
SELECT     CDate, LEFT(TableNo, 4) AS TABLENO, 0 AS TABL, SUM(Total) AS ROOM, 0 AS PARCEL, 0 AS BANQUET, 0 AS COMP, SUM(Service) AS SERVICE, 
                      SUM(Discount) AS DISCOUNT
FROM         BillMain
WHERE     (MONTH(CDate) = 3) AND LEFT(TableNo, 4) = 'ROOM'
GROUP BY CDate, LEFT(TableNo, 4)
UNION ALL
SELECT     CDate, 'PARCEL' AS TABLENO, 0 AS TABL, 0 AS ROOM, SUM(Total) AS PARCEL, 0 AS BANQUET, 0 AS COMP, SUM(Service) AS SERVICE, 
                      SUM(Discount) AS DISCOUNT
FROM         BillMain
WHERE     (MONTH(CDate) = 3) AND LEFT(TableNo, 4) = 'TAKE'
GROUP BY CDate, LEFT(TableNo, 4)
UNION ALL
SELECT     CDate, 'PARCEL' AS TABLENO, 0 AS TABL, 0 AS ROOM, SUM(Total) AS PARCEL, 0 AS BANQUET, 0 AS COMP, SUM(Service) AS SERVICE, 
                      SUM(Discount) AS DISCOUNT
FROM         BillMain
WHERE     (MONTH(CDate) = 3) AND LEFT(TableNo, 4) = 'STAF'
GROUP BY CDate, LEFT(TableNo, 4)
UNION ALL
SELECT     CDate, LEFT(TableNo, 4) AS TABLENO, 0 AS TABL, 0 AS ROOM, 0 AS PARCEL, 0 AS BANQUET, SUM(Total) AS COMP, SUM(Service) AS SERVICE, 
                      SUM(Discount) AS DISCOUNT
FROM         BillMain1
WHERE     (MONTH(CDate) = 3) AND LEFT(TableNo, 4) = 'COMP'
GROUP BY CDate, LEFT(TableNo, 4) )
