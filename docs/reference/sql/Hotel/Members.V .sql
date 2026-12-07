CREATE VIEW dbo.Members
AS
SELECT        m.MemberId, m.FullName AS MemberName, ISNULL(m.Phone, 0) AS Phone, m.ImagePath, mt.member_description, m.MemberShipStatus, m.Pin, m.MemberShipCardNo, m.Limit
FROM            gymkhana.dbo.tblMembers AS m INNER JOIN
                         gymkhana.dbo.member_types AS mt ON m.MemberType = mt.member_id
WHERE        (m.MemberShipStatus = 1)
