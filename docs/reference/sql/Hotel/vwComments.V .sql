CREATE VIEW dbo.vwComments
AS
SELECT     Name, cdate, Food, Service, ServiceTime, send, starting, reply, address1, city, address2
FROM         dbo.Comments
WHERE     (send = 1)
