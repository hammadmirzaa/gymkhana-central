CREATE view vwSaleFinal as
(
 select cdate,sum(FB) as FB,sum(room) as room,sum(parsal) as parsal,sum(staff) as staff,sum(discount) as discount,sum(service)as service, sum(comp) as comp
 from vwSale
 group by cdate
 
)


