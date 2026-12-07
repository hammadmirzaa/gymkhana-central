CREATE VIEW dbo.vwEBR10sum
AS
SELECT     Department, SUM(sale) AS Sale, SUM(Recoveryy) AS Recovery, SUM(advance) AS Advance, SUM(Credit) AS Credit, SUM(cash) AS Cash, 
                      SUM(Creditcard) AS CreditCard, SUM(Banks) AS Banks
FROM         dbo.vwEBR10CAL
GROUP BY Department
