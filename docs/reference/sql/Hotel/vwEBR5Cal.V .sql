CREATE view vwEBR5Cal  as
SELECT     Department, sale, 0 AS Recoveryy, 0 AS advance, 0 AS Credit, 0 AS cash, 0 AS Creditcard, 0 AS Banks, BillType
FROM         dbo.vwEBR5
UNION ALL
SELECT     Department, 0 AS sale, Recoveryy, advance, Credit, 0 AS cash, Creditcard AS Creditcard, 0 AS Banks, BillType
FROM         dbo.vwEBR5
WHERE     (BillType = 'Credit Card')
UNION ALL
SELECT     Department, 0 AS sale, Recoveryy, advance, Credit, sale + Recoveryy + cash + advance AS cash, 0 AS Creditcard, 0 AS Banks, BillType
FROM         dbo.vwEBR5
WHERE     (BillType = 'Cash')
UNION ALL
SELECT     Department, 0 AS sale, Recoveryy, advance, Credit, 0 AS cash, 0 AS Creditcard, banks AS Banks, BillType
FROM         dbo.vwEBR5
WHERE     (BillType = 'Cheque')
UNION ALL
SELECT     Department, 0 AS sale, Recoveryy, advance,  credit AS Credit, 0 AS cash, 0 AS Creditcard, 0 AS Banks, BillType
FROM         dbo.vwEBR5
WHERE     (BillType = 'Credit')
