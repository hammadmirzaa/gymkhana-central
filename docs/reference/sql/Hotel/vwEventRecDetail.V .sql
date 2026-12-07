CREATE VIEW dbo.vwEventRecDetail
AS
SELECT     RecNo, Cdate, EventNo, Amount, Ctype, Remarks, Type
FROM         dbo.EventRec

